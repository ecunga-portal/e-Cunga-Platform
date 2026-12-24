import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Company from '../models/Company.js';
import { logActivity } from '../services/activityLog.service.js';
import { notifyRole } from '../services/notify.service.js';
import { isSmtpConfigured } from '../services/email/transport.js';
import { createAndEmailInviteOtp } from '../services/inviteCredentials.service.js';
import {
  emailSupervisorAccountDisabled,
  emailWorkspaceInviteTemporaryPassword,
  emailWorkspaceUserDeleted,
} from '../services/email/registration.emails.js';
import { nextUserIncrementalId } from '../services/sequence.service.js';
import InviteCredentialSetup from '../models/InviteCredentialSetup.js';
import PasswordReset from '../models/PasswordReset.js';
import { purgeTenantCompanyData } from '../services/companyPurge.service.js';
import { getPlanAllowedPermissions, getDefaultPermissions, planSeatLimit } from '../utils/permissions.js';
import { isBlank } from '../utils/validation.js';
import { safeMember } from '../services/user.service.js';
import { sessionCompanyId } from '../utils/request.js';
import { departmentKey, resolveDepartmentName } from '../services/department.service.js';

/** Match a user by string id or legacy ObjectId; non-admins are also limited to their company. */
interface UserIdQuery {
  $or: ({ _id: string } | { _id: mongoose.Types.ObjectId })[];
  companyId?: string;
}

export async function listUsers(req: Request, res: Response) {
  try {
    const actorCompany = await Company.findById(sessionCompanyId(req)).select('isPlatformTenant').lean();
    const scopeAll = req.user.role === 'admin' && actorCompany?.isPlatformTenant;
    const q = scopeAll ? {} : { companyId: sessionCompanyId(req) };
    const rows = await User.find(q).select('-passwordHash').sort({ fullName: 1 }).lean();
    const cIds = [...new Set(rows.map((u) => u.companyId).filter(Boolean))];
    const comps = cIds.length ? await Company.find({ _id: { $in: cIds } }).select('_id name').lean() : [];
    const nm = Object.fromEntries(comps.map((c) => [c._id, c.name]));
    res.json({
      users: rows.map((u) => safeMember(u, { companyName: nm[u.companyId] || u.companyName || '' })),
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Unable to list users.' });
  }
}

export async function inviteUser(req: Request, res: Response) {
  try {
    const company = await Company.findById(sessionCompanyId(req));
    if (!company) return res.status(404).json({ error: 'Company not found.' });

    const b = req.body || {};
    const role = b.role;
    
    let targetCompanyId = sessionCompanyId(req);
    let targetCompanyName = company.name;
    let targetIndustry = company.industry;

    const isPlatformNewTenant =
      req.user.role === 'admin' && company.isPlatformTenant && b.companyName && ['supervisor', 'supplier'].includes(role);

    // Admin creating a new tenant entity directly:
    if (isPlatformNewTenant) {
      const logoUrl = String(b.logoUrl || '').trim();
      const newCompanyId = role === 'supplier' ? `supplier_company_${crypto.randomUUID()}` : `company_${crypto.randomUUID()}`;
      const newComp = await Company.create({
        _id: newCompanyId,
        name: String(b.companyName).trim(),
        type: role === 'supplier' ? 'Supplier' : 'Client',
        registrationStatus: 'active',
        language: 'EN',
        currency: 'RWF',
        usersLimit: role === 'supplier' ? 5 : 10,
        industry: 'Other',
        logoUrl,
      });
      targetCompanyId = newComp._id;
      targetCompanyName = newComp.name;
      targetIndustry = newComp.industry;
    }

    const email = String(b.email || '').trim().toLowerCase();
    const adminRoles = ['clerk', 'supervisor', 'accountant', 'supplier'];
    const supervisorRoles = ['clerk', 'accountant', 'supplier'];
    const allowed = req.user.role === 'supervisor' ? supervisorRoles : adminRoles;
    if (!email || !allowed.includes(role)) {
      return res.status(400).json({ error: 'Valid email and role are required.' });
    }

    // Supervisors stay bound to workspace seat limits derived from the company's subscription plan.
    // planSeatLimit returns null for unlimited (enterprise/custom).
    if (['clerk', 'accountant', 'supervisor'].includes(role)) {
      const effectiveLimit = planSeatLimit(company.plan);
      if (effectiveLimit !== null) {
        const count = await User.countDocuments({
          companyId: targetCompanyId,
          role: { $in: ['clerk', 'accountant', 'supervisor'] },
        });
        if (count >= effectiveLimit) {
          const planLabel = String(company.plan || 'essential').charAt(0).toUpperCase() + String(company.plan || 'essential').slice(1);
          return res.status(400).json({
            error: `Staff seat limit reached for this company. The ${planLabel} plan allows up to ${effectiveLimit} staff members. Upgrade the plan to add more.`,
          });
        }
      }
    }

    const exists = await User.findOne({ email });
    if (exists) {
      return res.status(400).json({ error: 'A user with this email already exists.' });
    }

    const userId = crypto.randomUUID();
    const incrementalId = await nextUserIncrementalId();
    const fullName = String(b.fullName || email).trim();
    const inviteJobTitle = String(b.jobTitle ?? b.team ?? '').trim();
    const invitePhone = String(b.phone ?? '').trim();
    const inviteLocation = String(b.location ?? '').trim();
    let inviteDepartment = String(b.department ?? '').trim();
    /* Staff join one of the company's departments, so work can be followed per department. */
    if (inviteDepartment && ['clerk', 'accountant', 'supervisor'].includes(role) && !isPlatformNewTenant) {
      const known = await resolveDepartmentName(targetCompanyId, inviteDepartment);
      if (!known) return res.status(400).json({ error: 'Choose one of your departments.' });
      inviteDepartment = known;
    }
    if (
      req.user.role === 'supervisor' &&
      ['clerk', 'accountant'].includes(role) &&
      (isBlank(fullName) || isBlank(inviteJobTitle) || isBlank(invitePhone) || isBlank(inviteLocation) || isBlank(inviteDepartment))
    ) {
      return res
        .status(400)
        .json({ error: 'Full name, job title, phone, location, and department are required for clerk/accountant invites.' });
    }
    const newTeamMemberNoticeBody = `${fullName} — ${email}${inviteLocation ? ` — ${inviteLocation}` : ''}. Added as ${role}.`;
    /** Supplier: OTP + Activate flow. Clerk / accountant / supervisor: temporary password emailed when mail is configured. */
    const useEmailOtp = role === 'supplier' && !b.password && isSmtpConfigured();
    const useTemporaryPasswordInviteEmail =
      ['clerk', 'accountant', 'supervisor'].includes(role) && !b.password && isSmtpConfigured();

    const tempPassword = b.password ? String(b.password) : `Invite-${crypto.randomBytes(6).toString('hex')}`;
    const passwordHash = await bcrypt.hash(tempPassword, 10);

    const orgForInviteEmail = await Company.findById(targetCompanyId).select('name logoUrl').lean();
    const inviteEmailCompanyName = String(orgForInviteEmail?.name || targetCompanyName || '').trim() || targetCompanyName;
    const inviteEmailLogoUrl = isPlatformNewTenant
      ? String(b.logoUrl || '').trim()
      : String(orgForInviteEmail?.logoUrl ?? company.logoUrl ?? '').trim();
    const inviteEmailSource = isPlatformNewTenant ? 'platform' : 'organization';

    await User.create({
      _id: userId,
      incrementalId,
      companyId: targetCompanyId,
      companyName: inviteEmailCompanyName,
      fullName,
      email,
      passwordHash,
      role,
      team: '',
      jobTitle: inviteJobTitle,
      phone: invitePhone,
      location: inviteLocation,
      department: inviteDepartment,
      isActive: useEmailOtp ? false : true,
      industry: targetIndustry,
      invitePending: Boolean(useEmailOtp),
      logoUrl: inviteEmailLogoUrl,
      permissions: getDefaultPermissions(role, company.plan || 'essential'),
    });

    let inviteEmailSent = false;
    let inviteEmailKind = null;
    if (useEmailOtp) {
      await createAndEmailInviteOtp({
        userId,
        email,
        fullName,
        companyName: inviteEmailCompanyName,
        role,
      });
      inviteEmailSent = true;
      inviteEmailKind = 'otp';
    } else if (useTemporaryPasswordInviteEmail) {
      const mailResult = await emailWorkspaceInviteTemporaryPassword({
        to: email,
        fullName,
        companyName: inviteEmailCompanyName,
        role,
        temporaryPassword: tempPassword,
        companyLogoUrl: inviteEmailLogoUrl,
        inviteSource: inviteEmailSource,
      });
      inviteEmailSent = Boolean(mailResult.ok && !mailResult.skipped);
      if (inviteEmailSent) inviteEmailKind = 'temporary_password';
    }

    await logActivity(targetCompanyId, req.user.id, 'user.invited', {
      meta: { email, role, fullName, location: inviteLocation },
    });
    const teamAddedGuideMeta = {
      newMemberEmail: email,
      newMemberRole: role,
      organizationName: inviteEmailCompanyName,
      newMemberName: fullName,
      newMemberLocation: inviteLocation,
      newMemberDepartment: inviteDepartment,
    };
    await notifyRole(targetCompanyId, 'supervisor', 'New team member', newTeamMemberNoticeBody, 'neutral', {
      excludeEmails: [email],
      guideType: 'team_member_added',
      guideMeta: teamAddedGuideMeta,
    });
    if (targetCompanyId === sessionCompanyId(req)) {
      await notifyRole(sessionCompanyId(req), 'admin', 'New team member', newTeamMemberNoticeBody, 'neutral', {
        excludeEmails: [email],
        guideType: 'team_member_added',
        guideMeta: teamAddedGuideMeta,
      });
    }

    const created = await User.findById(userId).select('-passwordHash').lean();
    if (!created) throw new Error('Invited user not found after create.'); // was a TypeError in safeMember; same 400
    res.status(201).json({
      user: safeMember(created),
      temporaryPassword:
        useEmailOtp || b.password || (useTemporaryPasswordInviteEmail && inviteEmailSent) ? undefined : tempPassword,
      inviteEmailSent,
      inviteEmailKind,
    });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: 'Unable to invite user.' });
  }
}

export async function toggleUserActive(req: Request, res: Response) {
  try {
    const query: UserIdQuery = {
      $or: [
        { _id: req.params.id },
        ...(mongoose.Types.ObjectId.isValid(req.params.id) ? [{ _id: new mongoose.Types.ObjectId(req.params.id) }] : [])
      ]
    };
    if (req.user.role !== 'admin') {
      query.companyId = sessionCompanyId(req);
    }
    const user = await User.findOne(query);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (user.role === 'admin') {
      return res.status(400).json({ error: 'Cannot deactivate the admin role from this endpoint.' });
    }
    if (req.user.role === 'supervisor' && ['admin', 'supervisor'].includes(user.role)) {
      return res.status(403).json({ error: 'Supervisors can only toggle clerk, accountant, and supplier accounts.' });
    }

    const willBeActive = !user.isActive;
    user.isActive = willBeActive;
    await user.save();

    let allCompanyUsersDisabled = false;
    let disabledCount = 0;

    // When disabling the supervisor of the company:
    // 1. Disable all users from that company
    // 2. Notify the supervisor by email
    if (user.role === 'supervisor' && !willBeActive) {
      const updateResult = await User.updateMany(
        { companyId: user.companyId, role: { $ne: 'admin' } },
        { $set: { isActive: false } }
      );
      disabledCount = updateResult.modifiedCount || 0;
      allCompanyUsersDisabled = true;

      const targetCompany = await Company.findById(user.companyId).select('name').lean();
      const companyDisplayName = targetCompany?.name || user.companyName || 'your company';

      // Notify supervisor(s) by email
      const supervisorsToNotify = await User.find({
        companyId: user.companyId,
        role: 'supervisor',
      })
        .select('email fullName')
        .lean();

      const recipients = new Map();
      if (user.email) {
        recipients.set(user.email.toLowerCase(), user.fullName || 'Supervisor');
      }
      for (const sup of supervisorsToNotify) {
        if (sup.email) {
          recipients.set(sup.email.toLowerCase(), sup.fullName || 'Supervisor');
        }
      }

      for (const [supEmail, supName] of recipients.entries()) {
        await emailSupervisorAccountDisabled({
          to: supEmail,
          fullName: supName,
          companyName: companyDisplayName,
          userCountDisabled: disabledCount,
        }).catch((e) => console.error('[workspace] supervisor disabled email error:', e));
      }

      await logActivity(user.companyId, req.user.id, 'company.all_users_disabled', {
        meta: {
          supervisorId: user._id,
          supervisorEmail: user.email,
          companyId: user.companyId,
          disabledCount,
        },
      });
    }

    await logActivity(sessionCompanyId(req), req.user.id, 'user.toggled', {
      meta: { userId: user._id, isActive: user.isActive },
    });

    const updated = await User.findById(user._id).select('-passwordHash').lean();
    if (!updated) throw new Error('User not found after update.'); // was a TypeError on updated.companyId; same 400
    const cnToggle =
      (await Company.findById(updated.companyId).select('name').lean())?.name || updated.companyName || '';
    res.json({
      user: safeMember(updated, { companyName: cnToggle }),
      allCompanyUsersDisabled,
      disabledCount,
      companyName: cnToggle,
    });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: 'Unable to update user.' });
  }
}

export async function updateUser(req: Request, res: Response) {
  try {
    const query: UserIdQuery = {
      $or: [
        { _id: req.params.id },
        ...(mongoose.Types.ObjectId.isValid(req.params.id) ? [{ _id: new mongoose.Types.ObjectId(req.params.id) }] : [])
      ]
    };
    if (req.user.role !== 'admin') {
      query.companyId = sessionCompanyId(req);
    }
    const user = await User.findOne(query);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (user.role === 'admin' && req.body?.role && req.body.role !== 'admin') {
      return res.status(400).json({ error: 'Cannot change primary admin role here.' });
    }
    if (req.user.role === 'supervisor' && ['admin', 'supervisor'].includes(user.role)) {
      return res.status(403).json({ error: 'Supervisors cannot edit admin or supervisor accounts here.' });
    }

    const b = req.body || {};
    let isDisablingSupervisor = false;
    if (b.isActive !== undefined) {
      const willBeActive = Boolean(b.isActive);
      if (user.role === 'admin' && !willBeActive) {
        return res.status(400).json({ error: 'Cannot deactivate the admin role.' });
      }
      if (req.user.role === 'supervisor' && ['admin', 'supervisor'].includes(user.role)) {
        return res.status(403).json({ error: 'Supervisors cannot modify supervisor active status.' });
      }
      if (user.isActive !== false && !willBeActive && user.role === 'supervisor') {
        isDisablingSupervisor = true;
      }
      user.isActive = willBeActive;
    }
    if (b.fullName !== undefined) user.fullName = String(b.fullName).trim();
    if (b.team !== undefined) user.team = String(b.team);
    if (b.jobTitle !== undefined) user.jobTitle = String(b.jobTitle).trim();
    if (b.phone !== undefined) user.phone = String(b.phone).trim();
    if (b.location !== undefined) user.location = String(b.location);
    if (b.department !== undefined) {
      const nextDepartment = String(b.department).trim();
      /* Existing people keep their department as is; a change must be to one of the company's departments. */
      if (nextDepartment && departmentKey(nextDepartment) !== departmentKey(user.department)) {
        const known = await resolveDepartmentName(String(user.companyId), nextDepartment);
        if (!known) return res.status(400).json({ error: 'Choose one of your departments.' });
        user.department = known;
      } else if (!nextDepartment || departmentKey(nextDepartment) !== departmentKey(user.department)) {
        user.department = nextDepartment;
      }
    }
    if (b.role !== undefined) {
      const allowedPatch =
        req.user.role === 'supervisor'
          ? ['clerk', 'accountant', 'supplier']
          : ['clerk', 'supervisor', 'accountant', 'supplier', 'admin'];
      if (!allowedPatch.includes(b.role)) {
        return res.status(403).json({ error: 'Invalid role for this action.' });
      }
      user.role = b.role;
    }
    const nextRole = String(b.role || user.role || '').trim();
    if (
      req.user.role === 'supervisor' &&
      ['clerk', 'accountant'].includes(nextRole) &&
      (isBlank(user.fullName) || isBlank(user.jobTitle || user.team) || isBlank(user.phone) || isBlank(user.location) || isBlank(user.department))
    ) {
      return res
        .status(400)
        .json({ error: 'Clerk/accountant profiles must include full name, job title, phone, location, and department.' });
    }

    const targetCompany = await Company.findById(user.companyId).lean();
    if (!targetCompany) return res.status(404).json({ error: 'User company not found.' });

    if (b.permissions !== undefined) {
      if (!Array.isArray(b.permissions)) {
        return res.status(400).json({ error: 'Permissions must be an array.' });
      }
      const isSuperOrAdmin = ['supervisor', 'admin'].includes(user.role) || ['supervisor', 'admin'].includes(b.role || '');
      const allowedList = isSuperOrAdmin 
        ? getPlanAllowedPermissions('custom') 
        : getPlanAllowedPermissions(targetCompany.plan || 'essential');
      const allowedNames: readonly string[] = allowedList;
      const invalid = b.permissions.filter((p: string) => !allowedNames.includes(p));
      if (invalid.length > 0) {
        return res.status(400).json({
          error: `Permissions [${invalid.join(', ')}] are not allowed under your company's active plan (${targetCompany.plan || 'essential'}). Please upgrade your plan to unlock these premium features.`
        });
      }
      user.permissions = b.permissions;
    } else if (b.role !== undefined) {
      // If role is updated but no permissions specified, auto-initialize default permissions for the new role
      user.permissions = getDefaultPermissions(b.role, targetCompany.plan || 'essential');
    }

    await user.save();

    if (isDisablingSupervisor) {
      const updateResult = await User.updateMany(
        { companyId: user.companyId, role: { $ne: 'admin' } },
        { $set: { isActive: false } }
      );
      const disabledCount = updateResult.modifiedCount || 0;
      const targetCompanyDoc = await Company.findById(user.companyId).select('name').lean();
      const companyDisplayName = targetCompanyDoc?.name || user.companyName || 'your company';

      const supervisorsToNotify = await User.find({
        companyId: user.companyId,
        role: 'supervisor',
      })
        .select('email fullName')
        .lean();

      const recipients = new Map();
      if (user.email) {
        recipients.set(user.email.toLowerCase(), user.fullName || 'Supervisor');
      }
      for (const sup of supervisorsToNotify) {
        if (sup.email) {
          recipients.set(sup.email.toLowerCase(), sup.fullName || 'Supervisor');
        }
      }

      for (const [supEmail, supName] of recipients.entries()) {
        await emailSupervisorAccountDisabled({
          to: supEmail,
          fullName: supName,
          companyName: companyDisplayName,
          userCountDisabled: disabledCount,
        }).catch((e) => console.error('[workspace] supervisor disabled email error:', e));
      }

      await logActivity(user.companyId, req.user.id, 'company.all_users_disabled', {
        meta: {
          supervisorId: user._id,
          supervisorEmail: user.email,
          companyId: user.companyId,
          disabledCount,
        },
      });
    }

    const updated = await User.findById(user._id).select('-passwordHash').lean();
    if (!updated) throw new Error('User not found after update.'); // was a TypeError on updated.companyId; same 400
    const cn =
      (await Company.findById(updated.companyId).select('name').lean())?.name || updated.companyName || '';
    res.json({ user: safeMember(updated, { companyName: cn }) });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: 'Unable to update user.' });
  }
}

export async function deleteUser(req: Request, res: Response) {
  try {
    const query: UserIdQuery = {
      $or: [
        { _id: req.params.id },
        ...(mongoose.Types.ObjectId.isValid(req.params.id) ? [{ _id: new mongoose.Types.ObjectId(req.params.id) }] : [])
      ]
    };
    if (req.user.role !== 'admin') {
      query.companyId = sessionCompanyId(req);
    }
    const user = await User.findOne(query);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (user.role === 'admin') {
      return res.status(400).json({ error: 'Cannot delete the admin role account.' });
    }
    if (req.user.role === 'supervisor' && user.role === 'supervisor') {
      return res.status(403).json({ error: 'Supervisors cannot delete other supervisors.' });
    }

    const deletedEmail = user.email;
    const deletedName = user.fullName || '';
    const deletedCompanyId = user.companyId;
    const companyRow =
      (await Company.findById(deletedCompanyId).select('name isPlatformTenant').lean()) || null;
    const deletedCompanyName = companyRow?.name || user.companyName || '';

    await emailWorkspaceUserDeleted({
      to: deletedEmail,
      fullName: deletedName,
      companyName: deletedCompanyName,
    }).catch((e) => console.error('[workspace] delete notify email:', e));

    await InviteCredentialSetup.deleteMany({ userId: user._id });
    await PasswordReset.deleteMany({ userId: user._id });

    await User.deleteOne({ _id: user._id });

    await logActivity(sessionCompanyId(req), req.user.id, 'user.deleted', {
      meta: {
        deletedUserId: user._id,
        deletedUserEmail: deletedEmail,
        deletedUserFullName: deletedName,
        deletedUserLocation: user.location || '',
        deletedCompanyId,
      },
    });

    let purgedCompanyId = null;
    const remaining = await User.countDocuments({ companyId: deletedCompanyId });
    if (remaining === 0 && companyRow && !companyRow.isPlatformTenant) {
      const purge = await purgeTenantCompanyData(deletedCompanyId);
      if (purge.ok) purgedCompanyId = deletedCompanyId;
      else if (purge.reason !== 'company_not_found') {
        console.error('[workspace] company purge after last user:', purge.reason, deletedCompanyId);
      }
    }

    res.json({ ok: true, deletedId: user._id, purgedCompanyId });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Unable to delete user.' });
  }
}
