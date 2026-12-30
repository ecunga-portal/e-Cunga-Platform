import type { NextFunction, Request, Response } from 'express';
import { verifyAuthToken } from '../utils/authToken.js';
import { isDatabaseReady } from '../config/database.js';
import { getMongoUserById } from '../services/auth.service.js';
import { resolveEffectivePermissions, type Permission } from '../utils/permissions.js';
import Company from '../models/Company.js';
import User, { type UserRole } from '../models/User.js';
import { findCompanyDepartment } from '../services/department.service.js';
import type { AuthUser } from '../types/express.js';

function parseToken(headerValue: string | undefined) {
  if (!headerValue || typeof headerValue !== 'string') return null;
  const [scheme, token] = headerValue.split(' ');
  if (scheme !== 'Bearer' || !token) return null;
  return token;
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  (async () => {
    try {
      const token = parseToken(req.headers.authorization);
      if (!token) {
        return res.status(401).json({ error: 'Authentication required.' });
      }

      const payload = verifyAuthToken(token);
      const sub = payload?.sub != null ? String(payload.sub) : '';
      if (!sub) {
        return res.status(401).json({ error: 'Invalid or expired token.' });
      }
      if (!isDatabaseReady()) {
        return res.status(503).json({ error: 'Database is unavailable. Try again shortly.' });
      }

      const user = await getMongoUserById(sub, payload.email);

      if (!user || user.isActive === false) {
        return res.status(401).json({ error: 'Session is no longer valid.' });
      }

      const sessionUser: AuthUser = {
        ...user,
        _id: user.id,
      };

      /* Clerk chose a department at sign-in: the session works in that department.
         The department is re-checked against the clerk's own company on every request. */
      if (user.role === 'clerk' && payload.departmentId) {
        const chosen = await findCompanyDepartment(String(user.companyId || ''), payload.departmentId);
        if (chosen) {
          sessionUser.department = chosen.name;
          if (String(chosen.location || '').trim()) sessionUser.location = chosen.location;
          sessionUser.sessionDepartmentId = String(chosen._id);
        }
      }

      req.user = sessionUser;
      return next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired token.' });
    }
  })().catch((err) => {
    console.error(err);
    return res.status(500).json({ error: 'Authentication failed.' });
  });
}

export function requireRoles(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!(roles as string[]).includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    return next();
  };
}

export function requirePermission(...perms: Permission[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    (async () => {
      try {
        if (!req.user) {
          return res.status(401).json({ error: 'Authentication required.' });
        }
        
        // Suppliers are external partners and bypass buyer subscription limits
        if (req.user.role === 'supplier') {
          return next();
        }
        
        let userPerms: Permission[] = [];
        if (['supervisor', 'admin'].includes(req.user.role)) {
          const co = req.user.companyId
            ? await Company.findById(req.user.companyId).select('plan').lean()
            : null;
          userPerms = resolveEffectivePermissions(req.user, co?.plan);
        } else if (req.user.companyId) {
          const supervisor = await User.findOne({ companyId: req.user.companyId, role: 'supervisor' }).lean();
          const co = await Company.findById(req.user.companyId).select('plan').lean();
          userPerms = supervisor
            ? resolveEffectivePermissions(supervisor, co?.plan)
            : [];
        }
        
        // If at least one of the required perms is present in userPerms, we pass!
        const hasAccess = perms.some(p => userPerms.includes(p));
        
        if (!hasAccess) {
          return res.status(403).json({ 
            error: `Access Denied: This operation requires one of [${perms.join(', ')}] permissions, which are currently inactive or not ticked for your workspace.` 
          });
        }
        
        return next();
      } catch (err) {
        console.error('[authMiddleware] requirePermission error:', err);
        return res.status(500).json({ error: 'Failed to verify custom permissions.' });
      }
    })().catch(next);
  };
}

/**
 * Allow requests carrying X-Database-Setup-Key when DATABASE_SETUP_KEY is set (bootstrap),
 * otherwise require an authenticated admin.
 */
export function requireSetupOrAdmin(req: Request, res: Response, next: NextFunction) {
  const secret = process.env.DATABASE_SETUP_KEY?.trim();
  if (secret && req.get('x-database-setup-key') === secret) {
    return next();
  }
  requireAuth(req, res, () => requireRoles('admin')(req, res, next));
}
