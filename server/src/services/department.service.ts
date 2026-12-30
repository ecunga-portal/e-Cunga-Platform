import crypto from 'node:crypto';
import Department from '../models/Department.js';
import User from '../models/User.js';
import StockItem from '../models/StockItem.js';
import Requisition from '../models/Requisition.js';
import Consumption from '../models/Consumption.js';
import { normalizeOrgScopePart } from './orgScope.service.js';

export interface DepartmentShape {
  id: string;
  name: string;
  description: string;
  location: string;
  headUserId: string;
  createdAt: string;
}

type DepartmentDoc = {
  _id: unknown;
  name: string;
  description?: string | null;
  location?: string | null;
  headUserId?: string | null;
  createdAt?: Date | null;
};

export function mapDepartment(d: DepartmentDoc): DepartmentShape {
  return {
    id: String(d._id),
    name: d.name,
    description: d.description || '',
    location: d.location || '',
    headUserId: d.headUserId || '',
    createdAt: d.createdAt ? new Date(d.createdAt).toISOString() : '',
  };
}

export const departmentKey = (name: unknown) => normalizeOrgScopePart(name);

/**
 * Gives every department name already in use (on staff or stock) its own record,
 * so companies that typed departments as free text before this feature keep them.
 * Idempotent: only missing names are created. The spelling used most often wins.
 */
export async function adoptExistingDepartments(companyId: string) {
  const [userNames, stockNames, existing] = await Promise.all([
    User.find({ companyId, role: { $in: ['clerk', 'accountant', 'supervisor'] } }).distinct('department'),
    StockItem.find({ companyId }).distinct('department'),
    Department.find({ companyId }).select('nameKey').lean(),
  ]);
  const known = new Set(existing.map((d) => d.nameKey));
  const spellings = new Map<string, Map<string, number>>();
  for (const raw of [...userNames, ...stockNames]) {
    const name = String(raw || '').trim().replace(/\s+/g, ' ');
    const key = departmentKey(name);
    if (!key || known.has(key)) continue;
    const m = spellings.get(key) || new Map<string, number>();
    m.set(name, (m.get(name) || 0) + 1);
    spellings.set(key, m);
  }
  const toCreate = [...spellings.entries()].map(([nameKey, m]) => ({
    _id: crypto.randomUUID(),
    companyId,
    nameKey,
    name: [...m.entries()].sort((a, b) => b[1] - a[1])[0][0],
  }));
  if (toCreate.length) {
    /* ordered:false + unique index: a parallel request creating the same name is harmless. */
    await Department.insertMany(toCreate, { ordered: false }).catch(() => undefined);
  }
}

export async function listDepartments(companyId: string): Promise<DepartmentShape[]> {
  const rows = await Department.find({ companyId }).sort({ name: 1 }).lean();
  return rows.map(mapDepartment);
}

/** Raw spellings of one department name across a company's records, for cascading a rename. */
async function spellingsOf(companyId: string, key: string) {
  const [u, s, r, c] = await Promise.all([
    User.find({ companyId }).distinct('department'),
    StockItem.find({ companyId }).distinct('department'),
    Requisition.find({ companyId }).distinct('requestingDepartment'),
    Consumption.find({ companyId }).distinct('department'),
  ]);
  return [...new Set([...u, ...s, ...r, ...c].map((v) => String(v ?? '')))].filter((v) => v && departmentKey(v) === key);
}

/** Moves every record that used the old name over to the new one, so clerk access keeps matching. */
export async function cascadeDepartmentRename(companyId: string, oldKey: string, newName: string) {
  const raw = await spellingsOf(companyId, oldKey);
  if (!raw.length) return;
  await Promise.all([
    User.updateMany({ companyId, department: { $in: raw } }, { $set: { department: newName } }),
    StockItem.updateMany({ companyId, department: { $in: raw } }, { $set: { department: newName } }),
    Requisition.updateMany({ companyId, requestingDepartment: { $in: raw } }, { $set: { requestingDepartment: newName } }),
    Consumption.updateMany({ companyId, department: { $in: raw } }, { $set: { department: newName } }),
  ]);
}

/** Staff whose department is this one (any spelling). */
export async function countDepartmentMembers(companyId: string, key: string) {
  const raw = await spellingsOf(companyId, key);
  if (!raw.length) return 0;
  return User.countDocuments({ companyId, role: { $in: ['clerk', 'accountant', 'supervisor'] }, department: { $in: raw } });
}

/**
 * The company's own spelling of a department, or null when it has no such department.
 * Used to keep invites and edits on the list (after adopting names already in use).
 */
export async function resolveDepartmentName(companyId: string, raw: unknown): Promise<string | null> {
  const key = departmentKey(raw);
  if (!key) return null;
  await adoptExistingDepartments(companyId);
  const doc = await Department.findOne({ companyId, nameKey: key }).select('name').lean();
  return doc ? doc.name : null;
}

/**
 * The company's department with this id, or null. Used at clerk sign-in so a clerk can
 * only pick a department that belongs to their own company.
 */
export async function findCompanyDepartment(companyId: string, departmentId: unknown) {
  const id = String(departmentId ?? '').trim();
  if (!id || !companyId) return null;
  await adoptExistingDepartments(companyId);
  return Department.findOne({ _id: id, companyId }).lean();
}

/** Departments a clerk may choose from at sign-in: only their own company's. */
export async function listSignInDepartments(companyId: string) {
  await adoptExistingDepartments(companyId);
  const rows = await listDepartments(companyId);
  return rows.map((d) => ({ id: d.id, name: d.name, location: d.location }));
}
