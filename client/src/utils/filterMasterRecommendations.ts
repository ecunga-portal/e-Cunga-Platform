/** Loose catalog row: fields are read defensively, so any value is accepted. */
type RecommendationRow = Partial<Record<'name' | 'category' | 'description' | '_id' | 'id' | 'sector' | 'unit', unknown>>;

/** Client-side filter for master-catalog recommendation rows (sector grids). */
export function filterMasterRecommendations<T extends RecommendationRow | null | undefined>(
  masterStock: readonly T[] | null | undefined,
  query: unknown,
): readonly T[] {
  const q = String(query ?? '').trim().toLowerCase();
  const list: readonly T[] = Array.isArray(masterStock) ? masterStock : [];
  if (!q) return list;
  return list.filter((m) => {
    if (!m || typeof m !== 'object') return false;
    const name = String(m.name ?? '').toLowerCase();
    const cat = String(m.category ?? '').toLowerCase();
    const desc = String(m.description ?? '').toLowerCase();
    const id = String(m._id ?? m.id ?? '').toLowerCase();
    const sector = String(m.sector ?? '').toLowerCase();
    const unit = String(m.unit ?? '').toLowerCase();
    return (
      name.includes(q) ||
      cat.includes(q) ||
      desc.includes(q) ||
      id.includes(q) ||
      sector.includes(q) ||
      unit.includes(q)
    );
  });
}
