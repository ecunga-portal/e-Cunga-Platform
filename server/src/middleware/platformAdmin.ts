import type { NextFunction, Request, Response } from 'express';
import Company from '../models/Company.js';

/**
 * Guards for the platform operator (admins of a company flagged `isPlatformTenant`).
 * Run after requireAuth.
 */

/** Platform-tenant admins only (back-office: inquiries, newsletter, campaigns, partners). */
export async function requirePlatformAdmin(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required.' });
    }

    const company = await Company.findById(req.user.companyId).select('isPlatformTenant').lean();
    if (!company?.isPlatformTenant) {
      return res.status(403).json({ error: 'Platform admin access required.' });
    }

    next();
  } catch (err) {
    console.error('Platform admin check error:', err);
    return res.status(500).json({ error: 'Server error.' });
  }
}

/** Platform-tenant workspace admins approve new company registrations. */
export async function requirePlatformRegistrationAdmin(req: Request, res: Response, next: NextFunction) {
  try {
    if (req.user?.role !== 'admin') {
      return res.status(403).json({ error: 'You need an admin account for this.' });
    }
    const company = await Company.findById(req.user.companyId).lean();
    if (!company?.isPlatformTenant) {
      return res.status(403).json({ error: 'Your company cannot use this page.' });
    }
    return next();
  } catch (e) {
    return res.status(500).json({ error: 'Authorization check failed.' });
  }
}
