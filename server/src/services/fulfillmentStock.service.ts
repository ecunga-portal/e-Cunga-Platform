import StockItem from '../models/StockItem.js';
import User from '../models/User.js';
import Consumption from '../models/Consumption.js';

/** The requisition fields read when closing a workflow (a Requisition document or lean record). */
export interface FulfilledRequisition {
  _id: unknown;
  clerkId?: string | null;
  location?: string | null;
  requestingDepartment?: string | null;
  lines?: ReadonlyArray<{
    description?: string | null;
    quantity?: number | null;
    suppliedQuantity?: number | null;
    unit?: string | null;
  }> | null;
}

function escapeRegex(s: unknown) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Increase on-hand stock from requisition lines when a workflow closes.
 * Goods go to the department and location the request was made from (a clerk may have
 * signed in to work for another department that day), falling back to the clerk's own.
 */
export async function applyRequisitionLinesToStock(companyId: string, reqDoc: FulfilledRequisition | null | undefined) {
  if (!reqDoc?.lines?.length) return { updated: [] };
  
  const clerkId = reqDoc.clerkId;
  const clerk = await User.findById(clerkId).lean();
  const loc = String(reqDoc.location || clerk?.location || '').trim();
  const dept = String(reqDoc.requestingDepartment || clerk?.department || '').trim();
  const updated: { itemId: string; name: string; added: number }[] = [];

  for (const line of reqDoc.lines) {
    const desc = String(line.description || '').trim();
    // Use suppliedQuantity if it is not null/undefined, otherwise fallback to requested quantity
    const finalQuantity = line.suppliedQuantity ?? line.quantity;
    const addQty = Math.max(0, Number(finalQuantity) || 0);
    if (!desc || addQty <= 0) continue;

    const rx = new RegExp(`^${escapeRegex(desc)}$`, 'i');
    
    // Search for a matching item in the same location/department first
    let stockDoc = await StockItem.findOne({ 
      companyId, 
      name: rx,
      location: loc,
      department: dept
    });

    if (!stockDoc) {
      // Create new stock item if it doesn't exist anywhere in company
      stockDoc = await StockItem.create({
        _id: `stock_${Date.now()}_${Math.random().toString(16).slice(2, 6)}`,
        companyId,
        ownerId: clerkId,
        name: desc,
        quantity: addQty,
        unit: String(line.unit || 'units'),
        category: 'General',
        location: loc || reqDoc.location || 'Warehouse',
        department: dept || reqDoc.requestingDepartment || '',
        minThreshold: 5,
      });
    } else {
      // Update existing item
      stockDoc.quantity = Math.max(0, Number(stockDoc.quantity || 0) + addQty);
      // If the item was "Check stock" (meaning it might have been in a different location), 
      // we might want to keep its original location, but here we just increase its qty.
      await stockDoc.save();
    }
    updated.push({ itemId: stockDoc._id, name: stockDoc.name, added: addQty });

    // Track this fulfillment as a movement so it shows on trends
    try {
      await Consumption.create({
        _id: `con_fulfillment_${Date.now()}_${Math.random().toString(16).slice(2, 6)}`,
        companyId,
        itemId: stockDoc._id,
        itemName: stockDoc.name,
        quantity: addQty,
        unit: stockDoc.unit,
        location: stockDoc.location,
        department: stockDoc.department,
        clerkId,
        purpose: 'Requisition fulfillment',
        consumptionKind: 'general',
        relatedRequisitionId: String(reqDoc._id)
      });
    } catch (e) {
      console.error('[fulfillmentStock] Failed to record consumption log:', e);
    }
  }

  return { updated };
}
