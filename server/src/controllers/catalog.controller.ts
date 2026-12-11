import type { Request, Response } from 'express';
import crypto from 'node:crypto';
import SupplierCatalogItem, { type SupplierCatalogItemRecord } from '../models/SupplierCatalogItem.js';
import ActivityLog from '../models/ActivityLog.js';
import Requisition from '../models/Requisition.js';
import { logActivity } from '../services/activityLog.service.js';
import { sessionCompanyId } from '../utils/request.js';

/**
 * Activity actions written for supplier stock. The supplier "Inventory movements" report reads these
 * from portal state, so keep the meta shape stable: { listingId, name, unit, delta, quantityAfter, reason }.
 */
const MOVEMENT_ACTIONS = {
  created: 'supplier.catalog.created',
  updated: 'supplier.catalog.updated',
  received: 'supplier.stock.received',
  issued: 'supplier.stock.issued',
  deleted: 'supplier.catalog.deleted',
} as const;

function serializeCatalogItem(row: SupplierCatalogItemRecord & { _id: string }) {
  return {
    id: row._id,
    name: row.name,
    sku: row.sku,
    category: row.category,
    price: row.price,
    quantity: row.quantity,
    minThreshold: row.minThreshold,
    maxThreshold: row.maxThreshold,
    unit: row.unit,
    description: row.description,
    storageLocation: row.storageLocation,
    batchNumber: row.batchNumber || '',
    expiryDate: row.expiryDate || '',
    listed: row.listed !== false,
  };
}

function cleanExpiry(value: unknown) {
  const s = String(value || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

/** Loads a listing in the caller's company; suppliers may only touch their own rows. */
async function findOwnListing(req: Request, res: Response) {
  const row = await SupplierCatalogItem.findOne({ _id: String(req.params.id), companyId: sessionCompanyId(req) });
  if (!row) {
    res.status(404).json({ error: 'Product not found.' });
    return null;
  }
  if (req.user.role === 'supplier' && row.supplierId !== req.user.id) {
    res.status(403).json({ error: 'You can only manage your own products.' });
    return null;
  }
  return row;
}

export async function listCatalogItems(req: Request, res: Response) {
  const q: { companyId: string; supplierId?: string } = { companyId: sessionCompanyId(req) };
  if (req.user.role === 'supplier') {
    q.supplierId = req.user.id;
  }
  const items = await SupplierCatalogItem.find(q).sort({ updatedAt: -1 }).lean();
  res.json({ supplierCatalog: items.map(serializeCatalogItem) });
}

export async function saveCatalogItem(req: Request, res: Response) {
  try {
    const b = req.body || {};
    const supplierId = req.user.role === 'supplier' ? req.user.id : String(b.supplierId || '');
    if (!supplierId) {
      return res.status(400).json({ error: 'supplierId is required when saving catalog as admin.' });
    }

    const id = b.id ? String(b.id) : `sl_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
    const existing = await SupplierCatalogItem.findOne({ _id: id, companyId: sessionCompanyId(req) });

    if (existing && req.user.role === 'supplier' && existing.supplierId !== req.user.id) {
      return res.status(403).json({ error: 'Cannot edit another supplier listing.' });
    }

    const maxT = Math.max(1, Math.floor(Number(b.maxThreshold) || 100));
    let minT = Math.max(0, Math.floor(Number(b.minThreshold) || 0));
    if (minT > maxT) minT = maxT;

    const fields = {
      name: String(b.name || '').trim() || 'Untitled listing',
      sku: String(b.sku || '').trim() || `SKU-${id.replace(/\D/g, '').slice(-6) || 'NEW'}`,
      category: String(b.category || 'General').trim() || 'General',
      price: Math.max(0, Number(b.price) || 0),
      quantity: Math.max(0, Math.floor(Number(b.quantity) || 0)),
      minThreshold: minT,
      maxThreshold: maxT,
      unit: String(b.unit || 'units').trim() || 'units',
      description: String(b.description || ''),
      storageLocation: String(b.storageLocation || ''),
      batchNumber: String(b.batchNumber || '').trim(),
      expiryDate: cleanExpiry(b.expiryDate),
      listed: b.listed !== false,
    };

    const previousQuantity = existing ? Number(existing.quantity || 0) : 0;
    let row;
    if (existing) {
      Object.assign(existing, fields);
      await existing.save();
      row = existing;
    } else {
      row = await SupplierCatalogItem.create({
        _id: id,
        companyId: sessionCompanyId(req),
        supplierId,
        ...fields,
      });
    }

    await logActivity(sessionCompanyId(req), req.user.id, existing ? MOVEMENT_ACTIONS.updated : MOVEMENT_ACTIONS.created, {
      meta: {
        listingId: row._id,
        name: row.name,
        unit: row.unit,
        delta: Number(row.quantity || 0) - previousQuantity,
        quantityAfter: Number(row.quantity || 0),
        reason: existing ? 'Product details updated' : 'Product registered',
      },
    });

    res.status(201).json({ item: serializeCatalogItem(row.toObject()) });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: 'Unable to save catalog item.' });
  }
}

/**
 * POST /api/catalog/:id/adjust — { direction: 'in' | 'out', quantity, reason, orderId?, orderRef? }
 * A stock out may name the purchase order it was supplied for; each product can be issued once per order.
 */
export async function adjustCatalogStock(req: Request, res: Response) {
  try {
    const row = await findOwnListing(req, res);
    if (!row) return;

    const direction = req.body?.direction === 'out' ? 'out' : 'in';
    const qty = Math.floor(Number(req.body?.quantity) || 0);
    if (qty <= 0) {
      return res.status(400).json({ error: 'Quantity must be a positive whole number.' });
    }
    const current = Number(row.quantity || 0);
    if (direction === 'out' && qty > current) {
      return res.status(400).json({ error: `Only ${current} ${row.unit} in stock.` });
    }

    /* Optional link to the purchase order this stock out was delivered against. */
    const orderId = direction === 'out' ? String(req.body?.orderId || '').trim().slice(0, 120) : '';
    let orderRef = '';
    if (orderId) {
      const order = await Requisition.findById(orderId).select('supplierId status').lean<{ supplierId?: string; status?: string }>();
      if (!order || String(order.supplierId || '') !== String(row.supplierId || '')) {
        return res.status(400).json({ error: 'That purchase order is not one of yours.' });
      }
      if (order.status === 'rejected' || order.status === 'cancelled') {
        return res.status(400).json({ error: 'That purchase order was cancelled.' });
      }
      const already = await ActivityLog.exists({
        companyId: sessionCompanyId(req),
        action: MOVEMENT_ACTIONS.issued,
        'payload.meta.listingId': row._id,
        'payload.meta.orderId': orderId,
      });
      if (already) {
        return res.status(409).json({ error: `Stock out for ${row.name} is already recorded on this order.` });
      }
      orderRef = String(req.body?.orderRef || '').trim().slice(0, 60);
    }

    const delta = direction === 'in' ? qty : -qty;
    row.quantity = current + delta;
    await row.save();

    const reason = String(req.body?.reason || '').trim().slice(0, 200);
    await logActivity(
      sessionCompanyId(req),
      req.user.id,
      direction === 'in' ? MOVEMENT_ACTIONS.received : MOVEMENT_ACTIONS.issued,
      {
        meta: {
          listingId: row._id,
          name: row.name,
          unit: row.unit,
          delta,
          quantityAfter: row.quantity,
          reason: reason || (direction === 'in' ? 'Stock received' : 'Stock issued'),
          ...(orderId ? { orderId, orderRef } : {}),
        },
      }
    );

    res.json({ item: serializeCatalogItem(row.toObject()) });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: 'Unable to adjust stock.' });
  }
}

/** DELETE /api/catalog/:id */
export async function deleteCatalogItem(req: Request, res: Response) {
  try {
    const row = await findOwnListing(req, res);
    if (!row) return;

    await SupplierCatalogItem.deleteOne({ _id: row._id });
    await logActivity(sessionCompanyId(req), req.user.id, MOVEMENT_ACTIONS.deleted, {
      meta: {
        listingId: row._id,
        name: row.name,
        unit: row.unit,
        delta: -Number(row.quantity || 0),
        quantityAfter: 0,
        reason: 'Product removed from catalog',
      },
    });
    res.json({ ok: true, id: row._id });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: 'Unable to delete product.' });
  }
}
