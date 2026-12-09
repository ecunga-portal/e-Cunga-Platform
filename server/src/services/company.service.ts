import Company from '../models/Company.js';

/** Company lookups shared across features. */

export async function hospitalDisplayName(cid: string) {
  const c = await Company.findById(cid).select('name').lean();
  return c?.name || 'Your organization';
}
