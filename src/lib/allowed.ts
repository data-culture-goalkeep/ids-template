/**
 * A client can change a Goalkeep default choice (its labels, order, or hide it) by saving its own row with the same
 * list and value. This keeps the client's row where both exist, then drops hidden choices and sorts by order.
 */
export function mergeAllowed<R extends { list_name: string; value: string; client_id?: string | null; is_active?: boolean | number | null; sort_order?: number | null }>(rows: R[]): R[] {
  const pick = new Map<string, R>()
  for (const r of rows) {
    const k = `${r.list_name}\u0000${r.value}`, had = pick.get(k)
    if (!had || (!had.client_id && r.client_id)) pick.set(k, r)
  }
  return [...pick.values()].filter(r => r.is_active !== false && r.is_active !== 0).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
}
