import PortalNotification from '../models/PortalNotification.js';
import User from '../models/User.js';
import type { StockItemRecord } from '../models/StockItem.js';
import { notifyUser, notifyRole } from './notify.service.js';
import { clerkCanAccessStockItem, compactNotifyScope, stockItemNotifyScope, portalBroadcastMatchesUser } from './orgScope.service.js';
import { sendLowStockAlert } from './email/system.emails.js';

function parseExpiry(str: string | null | undefined) {
  if (!str || !String(str).trim()) return null;
  const d = new Date(str);
  return Number.isNaN(d.getTime()) ? null : d;
}

function daysUntilExpiry(date: Date) {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const e = new Date(date);
  e.setHours(0, 0, 0, 0);
  return Math.ceil((e.getTime() - now.getTime()) / 86400000);
}

/**
 * When expiry is within 1–30 days: notify the owning clerk (email + inbox) and all company supervisors
 * (for clerk-owned stock only). Deduped ~48h per item title.
 */
export async function notifyExpiryApproachingIfNeeded({ companyId, item }: { companyId: string; item: StockItemRecord }) {
  const exp = parseExpiry(item.expiryDate);
  if (!exp) return;
  const days = daysUntilExpiry(exp);
  if (days <= 0 || days > 30) return;

  const ownerId = String(item.ownerId || '').trim();
  if (!ownerId) return;

  const title = `Expiry approaching: ${item.name}`;
  const since = new Date(Date.now() - 48 * 3600 * 1000);
  const recent = await PortalNotification.findOne({ companyId, title, createdAt: { $gte: since } }).lean();
  if (recent) return;

  const body = `${item.name} expires in ${days} day(s) (${item.expiryDate}).`;

  const owner = await User.findById(ownerId).select('role companyId').lean();
  if (!owner || String(owner.companyId) !== String(companyId)) return;

  if (owner.role === 'clerk') {
    await notifyUser(ownerId, title, body, 'warn');
  } else {
    const clerks = await User.find({ companyId, role: 'clerk', isActive: true })
      .select('_id location department team')
      .lean();
    for (const clerk of clerks) {
      if (!clerkCanAccessStockItem(clerk, item)) continue;
      await notifyUser(String(clerk._id), title, body, 'warn', { skipEmail: true });
    }
  }

  await notifyRole(companyId, 'supervisor', title, body, 'warn', compactNotifyScope(stockItemNotifyScope(item)));
}

export function normalizeSharedScope(value: unknown) {
  const v = String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (v === 'nurse' || v === 'nurses') return 'nursing';
  if (v === 'lab' || v === 'labs' || v === 'laboratory') return 'laboratory';
  if (
    v.includes('silverback') ||
    v.includes('silver back') ||
    v.includes('sliverback') ||
    v.includes('siliverback') ||
    v.includes('silverbacl')
  ) return 'silverback mall';
  return v;
}

export async function clerksForItemScope(companyId: string, item: StockItemRecord) {
  const scopeLocation = normalizeSharedScope(item?.location);
  const scopeDepartment = normalizeSharedScope(item?.department);
  if (!scopeLocation || !scopeDepartment) return [];
  return await User.find({
    companyId,
    role: 'clerk',
    isActive: true,
    location: item.location,
    $or: [
      { department: item.department },
      { department: { $regex: new RegExp(`^${scopeDepartment}$`, 'i') } },
      { team: item.department },
      { team: { $regex: new RegExp(`^${scopeDepartment}$`, 'i') } },
    ],
  })
    .select('_id email fullName')
    .lean();
}

export async function dispatchLowStockEmail(companyId: string, item: StockItemRecord) {
  try {
    const scopeRow = stockItemNotifyScope(item);
    const supervisors = await User.find({
      companyId,
      role: 'supervisor',
      isActive: true,
    })
      .select('email location department team')
      .lean();
    const clerks = await clerksForItemScope(companyId, item);
    const scopedSupervisors = supervisors.filter((s) => portalBroadcastMatchesUser(scopeRow, s));
    const uniqueEmails = [...new Set([
      ...scopedSupervisors.map((s) => String(s.email || '').trim().toLowerCase()),
      ...clerks.map((c) => String(c.email || '').trim().toLowerCase()),
    ])].filter(Boolean);
    
    for (const email of uniqueEmails) {
      await sendLowStockAlert(email, [item]).catch(e => console.error('[stock] email alert failed:', e));
    }
  } catch (err) {
    console.error('[stock] dispatch error:', err);
  }
}
