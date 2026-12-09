import type { Request, Response } from 'express';
import Company, { type CompanyRecord } from '../models/Company.js';
import { logActivity } from '../services/activityLog.service.js';

export async function getCompany(req: Request, res: Response) {
  const company = await Company.findById(req.user.companyId).lean();
  if (!company) return res.status(404).json({ error: 'Company not found.' });
  res.json({
    company: {
      id: company._id,
      name: company.name,
      type: company.type,
      industry: company.industry,
      language: company.language,
      currency: company.currency,
      usersLimit: company.usersLimit,
      skuLimit: company.skuLimit || 200,
      plan: company.plan || 'essential',
      legalName: company.legalName,
      taxId: company.taxId,
      address: company.address,
      lowStockThreshold: company.lowStockThreshold,
      anomalyDetection: company.anomalyDetection,
      auditRetention: company.auditRetention,
      sessionTimeout: company.sessionTimeout,
      logoUrl: company.logoUrl,
    },
  });
}

export async function updateCompany(req: Request, res: Response) {
  try {
    const company = await Company.findById(req.user.companyId);
    if (!company) return res.status(404).json({ error: 'Company not found.' });

    const b = req.body || {};
    const patch: Partial<CompanyRecord> = {};
    if (b.name !== undefined) patch.name = String(b.name).trim();
    if (b.type !== undefined) patch.type = String(b.type);
    if (b.language !== undefined) patch.language = String(b.language);
    if (b.currency !== undefined) patch.currency = String(b.currency);
    if (b.usersLimit !== undefined && req.user.role === 'admin') {
      const n = Math.max(1, Math.min(500, Number(b.usersLimit) || 10));
      patch.usersLimit = n;
    }
    if (b.industry !== undefined) patch.industry = String(b.industry);
    if (b.legalName !== undefined) patch.legalName = String(b.legalName).trim();
    if (b.taxId !== undefined) patch.taxId = String(b.taxId).trim();
    if (b.address !== undefined) patch.address = String(b.address).trim();
    if (b.lowStockThreshold !== undefined) patch.lowStockThreshold = Number(b.lowStockThreshold) || 15;
    if (b.anomalyDetection !== undefined) patch.anomalyDetection = Boolean(b.anomalyDetection);
    if (b.auditRetention !== undefined) patch.auditRetention = String(b.auditRetention);
    if (b.sessionTimeout !== undefined) patch.sessionTimeout = String(b.sessionTimeout);
    if (b.logoUrl !== undefined) patch.logoUrl = String(b.logoUrl);

    Object.assign(company, patch);
    await company.save();

    await logActivity(req.user.companyId, req.user.id, 'company.settings.updated', { meta: patch });

    res.json({
      company: {
        id: company._id,
        name: company.name,
        type: company.type,
        industry: company.industry,
        language: company.language,
        currency: company.currency,
        usersLimit: company.usersLimit,
        skuLimit: company.skuLimit || 200,
        plan: company.plan || 'essential',
        legalName: company.legalName,
        taxId: company.taxId,
        address: company.address,
        lowStockThreshold: company.lowStockThreshold,
        anomalyDetection: company.anomalyDetection,
        auditRetention: company.auditRetention,
        sessionTimeout: company.sessionTimeout,
        logoUrl: company.logoUrl,
      },
    });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: 'Unable to update company.' });
  }
}
