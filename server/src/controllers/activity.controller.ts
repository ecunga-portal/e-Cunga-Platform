import type { Request, Response } from 'express';
import ActivityLog from '../models/ActivityLog.js';

export async function listActivityLogs(req: Request, res: Response) {
  const companyId = String(req.user.companyId);
  const logs = await ActivityLog.find({ companyId })
    .sort({ createdAt: -1 })
    .limit(200)
    .populate('userId', 'fullName email role');
  res.json({ logs });
}
