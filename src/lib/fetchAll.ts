/**
 * Supabase returns at most 1,000 rows per request (the project's "Max rows" setting), whatever range is asked for, and
 * gives no error when it stops there. This reads the first page with the total count, then the remaining pages side by
 * side, so a long table comes back whole. `page` must ask for an exact count and sort by something unique (add the id
 * last), or rows could repeat or go missing between pages.
 */
type Page = { data: unknown; error: { message: string } | null; count?: number | null }
const PAGE = 1000

export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<Page>): Promise<T[]> {
  const read = async (from: number, to: number) => {
    const r = await page(from, to)
    if (r.error) throw new Error(r.error.message)
    return { rows: (r.data ?? []) as T[], count: r.count ?? null }
  }
  const first = await read(0, PAGE - 1)
  const step = first.rows.length
  if (first.count == null || !step || step >= first.count) return first.rows
  const starts: number[] = []
  for (let from = step; from < first.count; from += step) starts.push(from)
  const rest = await Promise.all(starts.map(from => read(from, from + step - 1)))
  const all = first.rows.concat(...rest.map(r => r.rows))
  // Better an error than a total that is quietly too low.
  if (all.length < first.count) throw new Error(`Only ${all.length} of ${first.count} records loaded`)
  return all
}
