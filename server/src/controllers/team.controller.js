import User from '../models/User.js';

export async function listSupplierUsers(req, res) {
  const cid = String(req.user.companyId);
  const users = await User.find({ companyId: cid, role: 'supplier', isActive: true })
    .select('email fullName role')
    .sort({ fullName: 1 })
    .lean();
  res.json({ users });
}
