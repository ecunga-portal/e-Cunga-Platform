import type { Request, Response } from 'express';
import { emailCompanyRegistrationRejected, emailUserAccountApproved } from '../services/email/registration.emails.js';
import Company from '../models/Company.js';
import User from '../models/User.js';
import { logActivity } from '../services/activityLog.service.js';
import { canonicalIndustryFromInput, industryDisplayLabel } from '../utils/industry.js';

export async function listPendingCompanies(_req: Request, res: Response) {
  try {
    const companies = await Company.find({ registrationStatus: 'pending' }).sort({ createdAt: -1 }).lean();
    const out = await Promise.all(
      companies.map(async (c) => {
        const u = await User.findOne({ companyId: c._id })
          .sort({ createdAt: 1 })
          .select('email fullName phone jobTitle team location industry role')
          .lean();
        return {
          id: c._id,
          name: c.name,
          industry: c.industry,
          type: c.type || '',
          location: c.location || '',
          address: c.address || '',
          legalName: c.legalName || '',
          taxId: c.taxId || '',
          currency: c.currency || '',
          language: c.language || '',
          logoUrl: c.logoUrl || '',
          plan: c.plan || 'essential',
          usersLimit: c.usersLimit || 3,
          skuLimit: c.skuLimit || 200,
          isSupplierCompany: Boolean(c.isSupplierCompany),
          createdAt: c.createdAt,
          updatedAt: c.updatedAt,
          contactEmail: u?.email || '',
          contactName: u?.fullName || '',
          contactPhone: u?.phone || '',
          contactJobTitle: u?.jobTitle || '',
          contactTeam: u?.team || '',
          contactLocation: u?.location || '',
          contactRole: u?.role || '',
        };
      })
    );
    res.json({ companies: out });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Unable to load pending registrations.' });
  }
}

export async function listCompanies(_req: Request, res: Response) {
  try {
    const companies = await Company.find().sort({ createdAt: -1 }).lean();
    const out = await Promise.all(
      companies.map(async (c) => {
        const u = await User.findOne({ companyId: c._id })
          .sort({ createdAt: 1 })
          .select('email fullName phone jobTitle team location industry role')
          .lean();
        return {
          id: c._id,
          name: c.name,
          industry: c.industry,
          type: c.type || '',
          location: c.location || '',
          address: c.address || '',
          legalName: c.legalName || '',
          taxId: c.taxId || '',
          currency: c.currency || '',
          language: c.language || '',
          logoUrl: c.logoUrl || '',
          plan: c.plan || 'essential',
          usersLimit: c.usersLimit || 3,
          skuLimit: c.skuLimit || 200,
          registrationStatus: c.registrationStatus || 'active',
          isSupplierCompany: Boolean(c.isSupplierCompany),
          createdAt: c.createdAt,
          updatedAt: c.updatedAt,
          contactEmail: u?.email || '',
          contactName: u?.fullName || '',
          contactPhone: u?.phone || '',
          contactJobTitle: u?.jobTitle || '',
          contactTeam: u?.team || '',
          contactLocation: u?.location || '',
          contactRole: u?.role || '',
        };
      })
    );
    res.json({ companies: out });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Unable to load companies.' });
  }
}

export async function approveCompany(req: Request, res: Response) {
  try {
    const companyId = String(req.body?.companyId || '').trim();
    if (!companyId) {
      return res.status(400).json({ error: 'companyId is required.' });
    }

    const company = await Company.findById(companyId);
    if (!company) return res.status(404).json({ error: 'Company not found.' });
    if (company.registrationStatus !== 'pending') {
      return res.status(400).json({ error: 'This company is not awaiting approval.' });
    }

    company.registrationStatus = 'active';

    const primaryUser = await User.findOne({ companyId }).sort({ createdAt: 1 }).select('industry').lean();
    const syncedIndustry = canonicalIndustryFromInput(
      industryDisplayLabel(company.industry) || primaryUser?.industry || company.industry
    );
    company.industry = syncedIndustry;
    await company.save();

    await User.updateMany(
      { companyId },
      { $set: { isActive: true, companyName: company.name, industry: syncedIndustry } }
    );

    await logActivity(req.user.companyId, req.user.id, 'company.registration.approved', {
      meta: { approvedCompanyId: companyId },
    });

    await emailUserAccountApproved({ companyId, companyName: company.name }).catch((e) =>
      console.error('[registration] approval email:', e)
    );

    res.json({ ok: true, companyId });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Unable to approve company.' });
  }
}

export async function rejectCompany(req: Request, res: Response) {
  try {
    const companyId = String(req.body?.companyId || '').trim();
    if (!companyId) return res.status(400).json({ error: 'companyId is required.' });

    const company = await Company.findById(companyId);
    if (!company) return res.status(404).json({ error: 'Company not found.' });
    if (company.registrationStatus !== 'pending') {
      return res.status(400).json({ error: 'This company is not awaiting approval.' });
    }

    company.registrationStatus = 'rejected';
    await company.save();

    await logActivity(req.user.companyId, req.user.id, 'company.registration.rejected', {
      meta: { rejectedCompanyId: companyId },
    });

    await emailCompanyRegistrationRejected({ companyId, companyName: company.name }).catch((e) =>
      console.error('[registration] rejection email:', e)
    );

    res.json({ ok: true, companyId });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Unable to reject company.' });
  }
}

export async function updateCompany(req: Request, res: Response) {
  try {
    const { companyId, name, industry, plan, usersLimit, skuLimit } = req.body || {};
    if (!companyId) return res.status(400).json({ error: 'companyId is required.' });

    const company = await Company.findById(companyId);
    if (!company) return res.status(404).json({ error: 'Company not found.' });

    if (name) company.name = String(name).trim();
    if (industry) company.industry = String(industry).trim();
    if (plan) company.plan = plan;
    if (usersLimit !== undefined) company.usersLimit = Number(usersLimit);
    if (skuLimit !== undefined) company.skuLimit = Number(skuLimit);
    await company.save();

    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Unable to update company.' });
  }
}
