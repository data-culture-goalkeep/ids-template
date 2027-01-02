import { useMemo } from 'react'
import { useQuery as useTanQuery } from '@tanstack/react-query'
import { useQuery as usePsQuery } from '@powersync/react'
import { ids } from './supabase'
import { BOOLEANS, JSONS, OFFLINE, db, safeJson, useHasSynced } from './powersync'
import { qc } from './queryClient'
import { fetchAll } from './fetchAll'

/**
 * One way to read and write simple rows that works in both modes, for the Sessions and Assessments modules:
 * offline mode reads and writes the device copy (PowerSync), otherwise Supabase directly.
 * Reads are equality filters on one table; screens join rows in code. Rows come back with real booleans and JSON.
 */
export type Where = Record<string, string | number | null | undefined>
export type RowsResult<T> = { data: T[] | undefined; isLoading: boolean; error: Error | null }
type Opts = { order?: string; desc?: boolean; enabled?: boolean }

const fromLocal = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).map(([k, v]) =>
  [k, BOOLEANS.has(k) && (v === 0 || v === 1) ? v === 1 : JSONS.has(k) && typeof v === 'string' ? safeJson(v) : v]))
const toLocal = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).map(([k, v]) =>
  [k, typeof v === 'boolean' ? (v ? 1 : 0) : v !== null && typeof v === 'object' ? JSON.stringify(v) : v ?? null]))

function useRowsLocal<T>(table: string, where: Where, { order, desc, enabled = true }: Opts = {}): RowsResult<T> {
  const synced = useHasSynced()
  const cols = Object.keys(where)
  const sql = `SELECT * FROM "${table}"${cols.length ? ' WHERE ' + cols.map(c => where[c] == null ? `${c} IS NULL` : `${c} = ?`).join(' AND ') : ''}`
    + (order ? ` ORDER BY ${order}${desc ? ' DESC' : ''}` : '')
  const params = cols.filter(c => where[c] != null).map(c => where[c])
  const q = usePsQuery<Record<string, unknown>>(enabled ? sql : 'SELECT 1 WHERE 0', enabled ? params : [])
  const data = useMemo(() => q.data?.map(r => fromLocal(r) as T), [q.data])
  const isLoading = enabled && (q.isLoading || !synced)
  return { data: isLoading ? undefined : data, isLoading, error: q.error ?? null }
}

function useRowsOnline<T>(table: string, where: Where, { order, desc, enabled = true }: Opts = {}): RowsResult<T> {
  const q = useTanQuery({
    enabled, queryKey: ['rows', table, where, order, desc],
    queryFn: () => fetchAll<T>((from, to) => {
      let req = ids().from(table).select('*', { count: 'exact' })
      for (const [k, v] of Object.entries(where)) req = v == null ? req.is(k, null) : req.eq(k, v)
      if (order) req = req.order(order, { ascending: !desc })
      // person_pii is keyed by person_id; every other table by id.
      return req.order(table === 'person_pii' ? 'person_id' : 'id').range(from, to)
    }),
  })
  return { data: q.data, isLoading: enabled && q.isPending, error: q.error }
}

/** Rows of one table matching every filter (a null filter value means IS NULL). */
export const useRows: <T>(table: string, where: Where, opts?: Opts) => RowsResult<T> = OFFLINE ? useRowsLocal : useRowsOnline

export type Change = { table: string; op: 'insert' | 'update'; row: Record<string, unknown> & { id: string } }

/**
 * Saves changes in order, all-or-nothing on the device. Online, inserts to the same table go in one request.
 * Inserts are upserts on id, so a retry after a dropped connection can't create duplicates.
 */
export async function saveRows(changes: Change[]) {
  if (OFFLINE && db) {
    await db.writeTransaction(async tx => {
      for (const { table, op, row } of changes) {
        const r = toLocal(table === 'person_pii' && op === 'insert' ? { ...row, person_id: row.id } : row)
        const cols = Object.keys(r).filter(c => c !== 'id')
        if (op === 'insert') await tx.execute(`INSERT INTO "${table}" (id, ${cols.join(', ')}) VALUES (?, ${cols.map(() => '?').join(', ')})`, [row.id, ...cols.map(c => r[c])])
        else if (cols.length) await tx.execute(`UPDATE "${table}" SET ${cols.map(c => `${c} = ?`).join(', ')} WHERE id = ?`, [...cols.map(c => r[c]), row.id])
      }
    })
    return
  }
  for (let i = 0; i < changes.length;) {
    const { table, op } = changes[i]
    if (op === 'insert') {
      const batch: Record<string, unknown>[] = []
      while (i < changes.length && changes[i].op === 'insert' && changes[i].table === table) batch.push(changes[i++].row)
      // person_pii is keyed by person_id in Postgres (on the device it also has id = person_id).
      const keyed = table === 'person_pii' ? batch.map(({ id, ...r }) => ({ ...r, person_id: id })) : batch
      const { error } = await ids().from(table).upsert(keyed, { onConflict: table === 'person_pii' ? 'person_id' : 'id' })
      if (error) throw new Error(error.message)
    } else {
      const { id, ...rest } = changes[i++].row
      const { error } = await ids().from(table).update(rest).eq(table === 'person_pii' ? 'person_id' : 'id', id)
      if (error) throw new Error(error.message)
    }
  }
  await Promise.all([...new Set(changes.map(c => c.table))].map(t => qc.invalidateQueries({ queryKey: ['rows', t] })))
}

export const uuid = () => crypto.randomUUID()
/** Today on the phone's own calendar (not UTC, which is a day behind in India before 5:30 am). */
export const todayIso = () => new Date().toLocaleDateString('en-CA')
