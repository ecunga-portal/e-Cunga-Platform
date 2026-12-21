import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import Department from '../models/Department.js';
import User from '../models/User.js';
import { logActivity } from '../services/activityLog.service.js';
import {
  adoptExistingDepartments,
  cascadeDepartmentRename,
  countDepartmentMembers,
  departmentKey,
  listDepartments,
  mapDepartment,
} from '../services/department.service.js';

const cid = (req: Request) => String(req.user.companyId);
const clean = (v: unknown, max = 500) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);

async function validHead(companyId: string, headUserId: string) {
  if (!headUserId) return true;
  return Boolean(await User.exists({ _id: headUserId, companyId, role: { $in: ['clerk', 'accountant', 'supervisor'] } }));
}

export async function list(req: Request, res: Response) {
  await adoptExistingDepartments(cid(req));
  res.json({ departments: await listDepartments(cid(req)) });
}

export async function create(req: Request, res: Response) {
  try {
    const name = clean(req.body?.name, 80);
    const key = departmentKey(name);
    if (!key) return res.status(400).json({ error: 'Enter a department name.' });
    if (await Department.exists({ companyId: cid(req), nameKey: key })) {
      return res.status(409).json({ error: 'A department with this name already exists.' });
    }
    const headUserId = clean(req.body?.headUserId, 80);
    if (!(await validHead(cid(req), headUserId))) return res.status(400).json({ error: 'Choose a head from your team.' });
    const doc = await Department.create({
      _id: crypto.randomUUID(),
      companyId: cid(req),
      name,
      nameKey: key,
      description: clean(req.body?.description),
      location: clean(req.body?.location, 120),
      headUserId,
    });
    await logActivity(cid(req), req.user.id, 'department.created', { meta: { name } });
    res.status(201).json({ department: mapDepartment(doc.toObject()) });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: 'Unable to create the department.' });
  }
}

export async function update(req: Request, res: Response) {
  try {
    const doc = await Department.findOne({ _id: req.params.id, companyId: cid(req) });
    if (!doc) return res.status(404).json({ error: 'Department not found.' });
    const b = req.body || {};
    const oldName = doc.name;
    const oldKey = doc.nameKey;

    if (b.name !== undefined) {
      const name = clean(b.name, 80);
      const key = departmentKey(name);
      if (!key) return res.status(400).json({ error: 'Enter a department name.' });
      if (key !== oldKey && (await Department.exists({ companyId: cid(req), nameKey: key }))) {
        return res.status(409).json({ error: 'A department with this name already exists.' });
      }
      doc.name = name;
      doc.nameKey = key;
    }
    if (b.description !== undefined) doc.description = clean(b.description);
    if (b.location !== undefined) doc.location = clean(b.location, 120);
    if (b.headUserId !== undefined) {
      const headUserId = clean(b.headUserId, 80);
      if (!(await validHead(cid(req), headUserId))) return res.status(400).json({ error: 'Choose a head from your team.' });
      doc.headUserId = headUserId;
    }
    await doc.save();
    if (doc.name !== oldName) await cascadeDepartmentRename(cid(req), oldKey, doc.name);
    await logActivity(cid(req), req.user.id, 'department.updated', { meta: { name: doc.name, previousName: oldName } });
    res.json({ department: mapDepartment(doc.toObject()) });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: 'Unable to update the department.' });
  }
}

export async function remove(req: Request, res: Response) {
  try {
    const doc = await Department.findOne({ _id: req.params.id, companyId: cid(req) });
    if (!doc) return res.status(404).json({ error: 'Department not found.' });
    const members = await countDepartmentMembers(cid(req), doc.nameKey);
    if (members > 0) {
      return res.status(409).json({
        error: `${members} ${members === 1 ? 'person is' : 'people are'} still in ${doc.name}. Move them to another department first.`,
      });
    }
    await doc.deleteOne();
    await logActivity(cid(req), req.user.id, 'department.deleted', { meta: { name: doc.name } });
    res.json({ ok: true });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: 'Unable to delete the department.' });
  }
}
