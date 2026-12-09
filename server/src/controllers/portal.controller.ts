import type { Request, Response } from 'express';
import { buildPortalState } from '../services/portalState.service.js';

export async function getPortalState(req: Request, res: Response) {
  try {
    const state = await buildPortalState(req.user.companyId, req.user);
    res.json(state);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to load portal state.' });
  }
}
