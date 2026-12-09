/** Requisition domain rules shared by requisition and invoice flows. */

/** Requisition.supplierId is the supplier user id; legacy rows may use supplier company id. */
export function assignedSupplierMatches(doc: { supplierId?: unknown }, reqUser: { id?: unknown; companyId?: unknown }) {
  const sid = doc.supplierId != null ? String(doc.supplierId).trim() : '';
  if (!sid) return false;
  const uid = reqUser.id != null ? String(reqUser.id).trim() : '';
  const co = reqUser.companyId != null ? String(reqUser.companyId).trim() : '';
  return (uid && sid === uid) || (co && sid === co);
}
