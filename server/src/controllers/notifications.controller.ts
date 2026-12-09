import type { Request, Response } from 'express';
import { errorMessage } from '../utils/errors.js';
import PortalNotification from '../models/PortalNotification.js';
import { portalRowVisibleToUser } from '../services/orgScope.service.js';

export async function listNotifications(req: Request, res: Response) {
  const role = req.user.role;
  const userId = req.user.id;
  // Also include notifications targeted directly to this user (for independent suppliers)
  const notifications = await PortalNotification.find({
    $or: [{ companyId: req.user.companyId, role }, { userId }],
  })
    .sort({ createdAt: -1 })
    .limit(300)
    .lean();

  const visible = notifications.filter((n) => portalRowVisibleToUser(n, req.user));

  res.json({
    notifications: visible.map((n) => ({
      id: n._id,
      role: n.role,
      severity: n.severity,
      title: n.title,
      body: n.body,
      isRead: Boolean(n.isRead),
      createdAt: n.createdAt ? new Date(n.createdAt).toISOString() : new Date().toISOString(),
    })),
  });
}

export async function markNotificationRead(req: Request, res: Response) {
  try {
    const n = await PortalNotification.findById(req.params.id);
    if (!n) return res.status(404).json({ error: 'Not found' });
    if (!portalRowVisibleToUser(n, req.user)) return res.status(404).json({ error: 'Not found' });
    n.isRead = true;
    await n.save();
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: errorMessage(error) });
  }
}

export async function deleteNotification(req: Request, res: Response) {
  try {
    const n = await PortalNotification.findById(req.params.id);
    if (!n) return res.status(404).json({ error: 'Not found' });
    if (!portalRowVisibleToUser(n, req.user)) return res.status(404).json({ error: 'Not found' });
    await PortalNotification.deleteOne({ _id: n._id });
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: errorMessage(error) });
  }
}
