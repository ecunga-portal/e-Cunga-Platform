import type { Request, Response } from 'express';
import crypto from 'node:crypto';
import StockItem from '../models/StockItem.js';
import Consumption from '../models/Consumption.js';
import StockEditRequest from '../models/StockEditRequest.js';
import { logActivity } from '../services/activityLog.service.js';
import { notifyRole, notifyUser } from '../services/notify.service.js';
import { notifyExpiryApproachingIfNeeded, clerksForItemScope, dispatchLowStockEmail } from '../services/stockAlert.service.js';
import Company from '../models/Company.js';
import { clerkCanAccessStockItem, compactNotifyScope, stockItemNotifyScope } from '../services/orgScope.service.js';
import { sessionCompanyId } from '../utils/request.js';

/** Stock level fields a clerk edit can change (and their previous values). */
interface StockLevelChanges {
  quantity?: number;
  minThreshold?: number;
  maxThreshold?: number;
}

export async function listStockItems(req: Request, res: Response) {
  const stockItems = await StockItem.find({ companyId: sessionCompanyId(req) }).sort({ updatedAt: -1 }).lean();
  res.json({ stockItems });
}

export async function listStockEditRequests(req: Request, res: Response) {
  try {
    let list = await StockEditRequest.find({ companyId: sessionCompanyId(req) }).sort({ updatedAt: -1 }).lean();
    if (req.user.role === 'clerk') {
      const stockIds = new Set(
        (await StockItem.find({ companyId: sessionCompanyId(req) }).select('_id name location department ownerId').lean())
          .filter((item) => clerkCanAccessStockItem(req.user, item))
          .map((item) => String(item._id))
      );
      list = list.filter(
        (row) =>
          String(row.requestedBy) === String(req.user.id) || stockIds.has(String(row.stockItemId))
      );
    }
    res.json({ stockEditRequests: list });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: 'Unable to load stock edit requests.' });
  }
}

export async function reviewStockEditRequest(req: Request, res: Response) {
  try {
    const editReq = await StockEditRequest.findById(req.params.id);
    if (!editReq) return res.status(404).json({ error: 'Edit request not found.' });
    if (editReq.companyId !== sessionCompanyId(req)) return res.status(403).json({ error: 'Forbidden.' });
    if (editReq.status !== 'pending') {
      return res.status(400).json({ error: 'This request has already been reviewed.' });
    }

    const decision = req.body?.decision === 'rejected' ? 'rejected' : 'approved';
    const note = String(req.body?.reviewerNote || '').trim();

    editReq.status = decision;
    editReq.reviewedById = req.user.id;
    editReq.reviewerNote = note;
    await editReq.save();

    const stockItem = await StockItem.findOne({ _id: editReq.stockItemId, companyId: sessionCompanyId(req) });

    if (decision === 'approved' && stockItem) {
      const prevQty = Number(stockItem.quantity || 0);

      // Nested path: Mongoose always materialises it; `!= null` also skips stored nulls (never written).
      const changed = editReq.changedFields;
      if (changed?.quantity != null) {
        stockItem.quantity = changed.quantity;
      }
      if (changed?.minThreshold != null) {
        stockItem.minThreshold = changed.minThreshold;
      }
      if (changed?.maxThreshold != null) {
        stockItem.maxThreshold = changed.maxThreshold;
      }

      await stockItem.save();

      const nextQty = Number(stockItem.quantity || 0);
      const deltaQuantity = nextQty - prevQty;

      await logActivity(sessionCompanyId(req), req.user.id, 'stock.item.updated', {
        meta: { stockId: stockItem._id, name: stockItem.name, deltaQuantity, viaEditRequest: editReq._id },
      });

      if (deltaQuantity !== 0) {
        const conId = `con_adjust_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
        await Consumption.create({
          _id: conId,
          companyId: sessionCompanyId(req),
          itemId: stockItem._id,
          itemName: stockItem.name,
          quantity: deltaQuantity,
          unit: stockItem.unit,
          location: stockItem.location,
          department: stockItem.department,
          clerkId: editReq.requestedBy,
          purpose: 'Stock adjustment (approved by supervisor)',
          consumptionKind: 'general',
        });
      }

      if (stockItem.quantity <= stockItem.minThreshold) {
        dispatchLowStockEmail(sessionCompanyId(req), stockItem).catch(() => {});
      }
    }

    await notifyUser(
      editReq.requestedBy,
      decision === 'approved' ? 'Stock edit request approved' : 'Stock edit request rejected',
      `Your request to edit "${editReq.stockItemName}" was ${decision} by the supervisor.${note ? ` Note: ${note}` : ''}`,
      decision === 'approved' ? 'ok' : 'bad',
      { skipEmail: true }
    );

    res.json({ editRequest: editReq, stockItem });
  } catch (error) {
    console.error('[stock] review edit request error:', error);
    res.status(400).json({ error: 'Unable to review edit request.' });
  }
}

export async function getStockItem(req: Request, res: Response) {

  try {
    const item = await StockItem.findOne({ _id: req.params.id, companyId: sessionCompanyId(req) }).lean();
    if (!item) return res.status(404).json({ error: 'Stock item not found.' });
    if (req.user.role === 'clerk' && !clerkCanAccessStockItem(req.user, item)) {
      return res.status(403).json({
        error: 'You can only view stock in your assigned department and location.',
      });
    }
    res.json({
      stockItem: {
        id: item._id,
        name: item.name,
        sku: item.sku,
        category: item.category,
        subcategory: item.subcategory || '',
        unit: item.unit,
        quantity: item.quantity,
        minThreshold: item.minThreshold,
        maxThreshold: item.maxThreshold,
        expiryDate: item.expiryDate || '',
        batchNumber: item.batchNumber || '',
        location: item.location,
        department: item.department || '',
        ownerId: item.ownerId,
        companyId: item.companyId,
      },
    });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: 'Unable to load stock item.' });
  }
}

/** A clerk who signed in to work for a department keeps what they add or edit in that department. */
function clerkSessionDepartment(req: Request): string {
  return req.user?.role === 'clerk' && req.user.sessionDepartmentId ? String(req.user.department || '').trim() : '';
}

export async function createStockItem(req: Request, res: Response) {
  try {
    const b = req.body || {};
    const comp = await Company.findById(sessionCompanyId(req)).lean();
    if (!comp) return res.status(404).json({ error: 'Company not found.' });
    
    const count = await StockItem.countDocuments({ companyId: sessionCompanyId(req) });
    const limit = comp.skuLimit || 200;
    if (count >= limit) {
      return res.status(403).json({ error: `SKU limit reached. Your plan allows up to ${limit} items.` });
    }

    const id = `stk_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
    const doc = await StockItem.create({
      _id: id,
      companyId: sessionCompanyId(req),
      name: String(b.name || '').trim() || 'Untitled item',
      sku: String(b.sku || ''),
      category: String(b.category || 'Uncategorized'),
      subcategory: String(b.subcategory || '').trim(),
      unit: String(b.unit || 'units'),
      quantity: Math.max(0, Number(b.quantity) || 0),
      minThreshold: Math.max(0, Number(b.minThreshold) || 0),
      maxThreshold: Math.max(0, Number(b.maxThreshold) || 0),
      expiryDate: String(b.expiryDate || ''),
      batchNumber: String(b.batchNumber || '').trim(),
      location: String(b.location || req.user.location || 'Warehouse A'),
      department: clerkSessionDepartment(req) || String(b.department || req.user.department || req.user.team || '').trim(),
      ownerId: String(b.ownerId || req.user.id),
    });
    await logActivity(sessionCompanyId(req), req.user.id, 'stock.item.added', {
      meta: { stockId: doc._id, name: doc.name },
    });

    if (doc.quantity > 0) {
      const conId = `con_initial_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      await Consumption.create({
        _id: conId,
        companyId: sessionCompanyId(req),
        itemId: doc._id,
        itemName: doc.name,
        quantity: doc.quantity,
        unit: doc.unit,
        location: doc.location,
        department: doc.department,
        clerkId: req.user.id,
        purpose: 'Initial inventory registration',
        consumptionKind: 'general',
      });
    }
    await notifyRole(
      sessionCompanyId(req),
      'supervisor',
      'New stock item registered',
      `${doc.name} was added to the stock register.`,
      'neutral',
      compactNotifyScope(stockItemNotifyScope(doc))
    );
    await notifyExpiryApproachingIfNeeded({ companyId: sessionCompanyId(req), item: doc.toObject?.() ? doc.toObject() : doc });
    if (doc.quantity <= doc.minThreshold) {
      // Real-time individual auto-requisition disabled. 
      // Requisitions now handled via batch check on 15th and last day of month.
    }
    // Email alert
    if (doc.quantity <= doc.minThreshold) {
      dispatchLowStockEmail(sessionCompanyId(req), doc).catch(() => {});
    }
    res.status(201).json({ stockItem: doc });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: 'Unable to create stock item.' });
  }
}

export async function consumeStockItem(req: Request, res: Response) {
  try {
    const item = await StockItem.findOne({ _id: req.params.id, companyId: sessionCompanyId(req) });
    if (!item) return res.status(404).json({ error: 'Stock item not found.' });

    if (req.user.role === 'clerk' && !clerkCanAccessStockItem(req.user, item)) {
      return res.status(403).json({
        error: 'You can only consume stock in your assigned department and location.',
      });
    }

    const qty = Math.max(0, Number(req.body?.quantity) || 0);
    if (qty <= 0) return res.status(400).json({ error: 'Quantity must be positive.' });

    item.quantity = Math.max(0, Number(item.quantity) - qty);
    await item.save();

    const conId = `con_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
    const kindRaw = String(req.body?.consumptionKind || '').toLowerCase();
    const consumptionKind = ['usage', 'bill'].includes(kindRaw) ? kindRaw : 'general';
    await Consumption.create({
      _id: conId,
      companyId: sessionCompanyId(req),
      itemId: item._id,
      itemName: item.name,
      quantity: qty,
      unit: item.unit,
      location: item.location,
      department: item.department,
      clerkId: req.user.id,
      purpose: String(req.body?.purpose || 'Consumption entry'),
      consumptionKind,
      relatedRequisitionId: String(req.body?.relatedRequisitionId || '').trim(),
    });

    await logActivity(sessionCompanyId(req), req.user.id, 'stock.item.consumed', {
      meta: { itemId: item._id, quantity: qty },
    });

    if (item.quantity <= item.minThreshold) {
      const clerks = await clerksForItemScope(sessionCompanyId(req), item);
      for (const c of clerks) {
        await notifyUser(
          String(c._id),
          'Low stock warning',
          `${item.name} dropped to ${item.quantity} ${item.unit}.`,
          'warn',
          { skipEmail: true }
        );
      }
      await notifyRole(
        sessionCompanyId(req),
        'supervisor',
        'Stock threshold reached',
        `${item.name} is now at or below minimum level.`,
        'warn',
        compactNotifyScope(stockItemNotifyScope(item))
      );
      // Real-time auto-requisition moved to scheduled batch check on 15th/30th.
    }

    // Email alert
    if (item.quantity <= item.minThreshold) {
      dispatchLowStockEmail(sessionCompanyId(req), item).catch(() => {});
    }

    await notifyExpiryApproachingIfNeeded({ companyId: sessionCompanyId(req), item: item.toObject?.() ? item.toObject() : item });

    res.json({ stockItem: item, consumptionId: conId });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: 'Unable to record consumption.' });
  }
}

/**
 * Clerk restock: add received quantity to an existing item without editing the item
 * or uploading supporting documents (GitHub issue #2).
 * Body: { quantity (> 0, required), note?, batchNumber?, expiryDate? }.
 */
export async function restockStockItem(req: Request, res: Response) {
  try {
    const companyId = sessionCompanyId(req);
    const item = await StockItem.findOne({ _id: req.params.id, companyId }).lean();
    if (!item) return res.status(404).json({ error: 'Stock item not found.' });

    if (req.user.role === 'clerk' && !clerkCanAccessStockItem(req.user, item)) {
      return res.status(403).json({
        error: 'You can only restock stock in your assigned department and location.',
      });
    }

    const rawQty = req.body?.quantity;
    const qty =
      typeof rawQty === 'number' || (typeof rawQty === 'string' && rawQty.trim() !== '')
        ? Number(rawQty)
        : NaN;
    if (!Number.isFinite(qty) || qty <= 0) {
      return res.status(400).json({ error: 'Received quantity must be greater than zero.' });
    }

    const note = String(req.body?.note || '').trim().slice(0, 500);
    const batchNumber = String(req.body?.batchNumber || '').trim();
    const expiryDate = String(req.body?.expiryDate || '').trim();
    if (expiryDate && Number.isNaN(new Date(expiryDate).getTime())) {
      return res.status(400).json({ error: 'Expiry date is not valid.' });
    }

    // Atomic increment so two restocks at the same time cannot overwrite each other.
    const setFields: Record<string, string> = {};
    if (batchNumber) setFields.batchNumber = batchNumber;
    if (expiryDate) setFields.expiryDate = expiryDate;
    const updated = await StockItem.findOneAndUpdate(
      { _id: item._id, companyId },
      { $inc: { quantity: qty }, ...(Object.keys(setFields).length ? { $set: setFields } : {}) },
      { new: true }
    );
    if (!updated) return res.status(404).json({ error: 'Stock item not found.' });

    const previousQuantity = Math.max(0, Number(updated.quantity || 0) - qty);

    // Positive general movement, so inventory movement views count it as a restock (IN).
    const conId = 'con_restock_' + Date.now() + '_' + crypto.randomBytes(2).toString('hex');
    await Consumption.create({
      _id: conId,
      companyId,
      itemId: updated._id,
      itemName: updated.name,
      quantity: qty,
      unit: updated.unit,
      location: updated.location,
      department: updated.department,
      clerkId: req.user.id,
      purpose: note ? 'Clerk restock: ' + note : 'Clerk restock',
      consumptionKind: 'general',
    });

    await logActivity(companyId, req.user.id, 'stock.item.restocked', {
      meta: {
        stockId: updated._id,
        name: updated.name,
        quantity: qty,
        previousQuantity,
        newQuantity: Number(updated.quantity || 0),
        note,
        batchNumber: updated.batchNumber || '',
        expiryDate: updated.expiryDate || '',
      },
    });

    await notifyRole(
      companyId,
      'supervisor',
      'Stock restocked',
      (req.user.fullName || 'A clerk') + ' added ' + qty + ' ' + updated.unit + ' of ' + updated.name + '. New quantity: ' + updated.quantity + ' ' + updated.unit + '.',
      'neutral',
      compactNotifyScope(stockItemNotifyScope(updated))
    );

    res.json({ stockItem: updated, added: qty, previousQuantity, movementId: conId });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: 'Unable to restock item.' });
  }
}

export async function updateStockItem(req: Request, res: Response) {
  try {
    const item = await StockItem.findOne({ _id: req.params.id, companyId: sessionCompanyId(req) });
    if (!item) return res.status(404).json({ error: 'Stock item not found.' });

    if (req.user.role === 'clerk' && !clerkCanAccessStockItem(req.user, item)) {
      return res.status(403).json({
        error: 'You can only update stock in your assigned department and location.',
      });
    }

    const b = req.body || {};
    const createdAt = item.createdAt || new Date();
    const hours = (Date.now() - new Date(createdAt).getTime()) / (1000 * 60 * 60);
    const olderThan24h = hours > 24;

    const requestedChanges: StockLevelChanges = {};
    const previousValues: StockLevelChanges = {};
    let hasRestrictedChanges = false;

    if (b.quantity !== undefined && Number(b.quantity) !== Number(item.quantity)) {
      requestedChanges.quantity = Math.max(0, Number(b.quantity));
      previousValues.quantity = Number(item.quantity);
      hasRestrictedChanges = true;
    }
    if (b.minThreshold !== undefined && Number(b.minThreshold) !== Number(item.minThreshold)) {
      requestedChanges.minThreshold = Math.max(0, Number(b.minThreshold));
      previousValues.minThreshold = Number(item.minThreshold);
      hasRestrictedChanges = true;
    }
    if (b.maxThreshold !== undefined && Number(b.maxThreshold) !== Number(item.maxThreshold)) {
      requestedChanges.maxThreshold = Math.max(0, Number(b.maxThreshold));
      previousValues.maxThreshold = Number(item.maxThreshold);
      hasRestrictedChanges = true;
    }

    if (req.user.role === 'clerk' && olderThan24h && hasRestrictedChanges) {
      const reqId = `ser_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const editRequest = await StockEditRequest.create({
        _id: reqId,
        companyId: sessionCompanyId(req),
        stockItemId: item._id,
        stockItemName: item.name,
        requestedBy: req.user.id,
        requestedByName: req.user.fullName || 'Clerk',
        changedFields: requestedChanges,
        previousValues,
        status: 'pending',
      });

      await notifyRole(
        sessionCompanyId(req),
        'supervisor',
        'Pending stock edit request',
        `${req.user.fullName || 'Clerk'} requested changes to stock item "${item.name}". Please approve or reject.`,
        'warn',
        compactNotifyScope(stockItemNotifyScope(item))
      );

      if (b.name !== undefined) item.name = String(b.name).trim();
      if (b.sku !== undefined) item.sku = String(b.sku);
      if (b.category !== undefined) item.category = String(b.category);
      if (b.subcategory !== undefined) item.subcategory = String(b.subcategory).trim();
      if (b.unit !== undefined) item.unit = String(b.unit);
      if (b.expiryDate !== undefined) item.expiryDate = String(b.expiryDate || '');
      if (b.location !== undefined) item.location = String(b.location);
      if (b.batchNumber !== undefined) item.batchNumber = String(b.batchNumber);
      if (b.department !== undefined && !clerkSessionDepartment(req)) item.department = String(b.department || '').trim();
      await item.save();

      return res.json({ stockItem: item, pendingRequest: true, editRequest });
    }

    const prevQty = Number(item.quantity || 0);

    if (b.name !== undefined) item.name = String(b.name).trim();
    if (b.sku !== undefined) item.sku = String(b.sku);
    if (b.category !== undefined) item.category = String(b.category);
    if (b.subcategory !== undefined) item.subcategory = String(b.subcategory).trim();
    if (b.unit !== undefined) item.unit = String(b.unit);
    if (b.quantity !== undefined) item.quantity = Math.max(0, Number(b.quantity) || 0);
    if (b.minThreshold !== undefined) item.minThreshold = Math.max(0, Number(b.minThreshold) || 0);
    if (b.maxThreshold !== undefined) item.maxThreshold = Math.max(0, Number(b.maxThreshold) || 0);
    if (b.expiryDate !== undefined) item.expiryDate = String(b.expiryDate || '');
    if (b.location !== undefined) item.location = String(b.location);
    if (b.batchNumber !== undefined) item.batchNumber = String(b.batchNumber);
    if (b.department !== undefined && !clerkSessionDepartment(req)) item.department = String(b.department || '').trim();

    await item.save();

    const nextQty = Number(item.quantity || 0);
    const deltaQuantity = nextQty - prevQty;

    await logActivity(sessionCompanyId(req), req.user.id, 'stock.item.updated', {
      meta: { stockId: item._id, name: item.name, deltaQuantity },
    });

    if (deltaQuantity !== 0) {
      const conId = `con_adjust_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      await Consumption.create({
        _id: conId,
        companyId: sessionCompanyId(req),
        itemId: item._id,
        itemName: item.name,
        quantity: deltaQuantity,
        unit: item.unit,
        location: item.location,
        department: item.department,
        clerkId: req.user.id,
        purpose: 'Manual stock level adjustment',
        consumptionKind: 'general',
      });
    }

    if (item.quantity <= item.minThreshold) {
      dispatchLowStockEmail(sessionCompanyId(req), item).catch(() => {});
    }

    res.json({ stockItem: item });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: 'Unable to update stock item.' });
  }
}

export async function deleteStockItem(req: Request, res: Response) {
  try {
    const item = await StockItem.findOne({ _id: req.params.id, companyId: sessionCompanyId(req) }).lean();
    if (!item) return res.status(404).json({ error: 'Stock item not found.' });

    const createdAt = item.createdAt || new Date();
    const hours = (Date.now() - new Date(createdAt).getTime()) / (1000 * 60 * 60);
    const olderThan24h = hours > 24;

    if (req.user.role === 'clerk' && olderThan24h) {
      return res.status(403).json({ error: 'Clerks are not allowed to delete items after 24 hours from creation.' });
    }

    if (req.user.role === 'clerk' && !clerkCanAccessStockItem(req.user, item)) {
      return res.status(403).json({
        error: 'You can only delete stock in your assigned department and location.',
      });
    }

    await StockItem.deleteOne({ _id: item._id, companyId: sessionCompanyId(req) });

    await logActivity(sessionCompanyId(req), req.user.id, 'stock.item.deleted', {
      meta: { stockId: item._id, name: item.name },
    });

    await notifyRole(
      sessionCompanyId(req),
      'supervisor',
      'Stock item removed',
      `${item.name} (SKU: ${item.sku || 'N/A'}) was permanently deleted from inventory.`,
      'warn',
      compactNotifyScope(stockItemNotifyScope(item))
    );

    res.json({ deleted: true, id: item._id });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: 'Unable to delete stock item.' });
  }
}
