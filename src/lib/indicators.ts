import { saveRows, todayIso, uuid, type Change } from './store'
import { OFFLINE } from './powersync'
import { track } from './analytics'

export type Outcome = { id: string; code: string | null; name: string; sort_order: number | null }
export type Indicator = { id: string; code: string | null; name: string; definition: string | null; unit: string | null; direction: string | null
  data_source: string | null; outcome_id: string | null; program_id: string | null; status: string | null; attributes: { sort?: number } | null }
export type Value = { id: string; indicator_id: string; time_period_id: string; site_id: string | null; cohort_id: string | null; value: number | null
  status: string | null; note: string | null; last_updated_by: string | null; created_by: string | null; updated_at?: string | null }
export type Target = { id: string; indicator_id: string; site_id: string | null; time_period_id: string | null; applies_to_all: boolean | null
  period_start: string | null; period_end: string | null; target_value: number | null }
export type Month = { id: string; name: string; start_date: string; end_date: string }

/** The monthly target for an indicator at a school: a school's own target wins over one that applies to all. */
export function targetFor(ts: Target[], indicatorId: string, siteId: string | null, monthStart: string) {
  const live = ts.filter(t => t.indicator_id === indicatorId && (!t.period_start || t.period_start <= monthStart) && (!t.period_end || monthStart <= t.period_end))
  return (live.find(t => t.site_id && t.site_id === siteId) ?? live.find(t => t.applies_to_all || !t.site_id))?.target_value ?? null
}
/** Whether a value meets its target, given which way is better. Null when there is nothing to compare. */
export function meets(v: number | null | undefined, target: number | null, direction: string | null) {
  if (v == null || target == null || direction === 'neutral') return null
  return direction === 'lower_is_better' ? v <= target : v >= target
}
/**
 * Program-wide figure for a month. Counts and money add up across schools. Percentages and scores are weighted by each
 * school's enrolled children, so a school of 200 counts four times a school of 50 (a plain average would mislead).
 * A school with no weight known counts once.
 */
export function combine(values: { value: number; weight?: number | null }[], unit: string | null) {
  if (!values.length) return null
  if (unit === 'count' || unit === 'inr') return values.reduce((a, b) => a + b.value, 0)
  const w = values.map(v => (v.weight && v.weight > 0 ? v.weight : 1))
  const total = w.reduce((a, b) => a + b, 0)
  return Math.round((values.reduce((a, v, i) => a + v.value * w[i], 0) / total) * 10) / 10
}
export const fmtValue = (v: number | null | undefined, unit: string | null) => v == null ? '—' : unit === 'percent' ? `${v}%` : unit === 'inr' ? `₹${v.toLocaleString('en-IN')}` : v.toLocaleString('en-IN')

/** Entry rules per unit (messages are i18n keys). Blank means "not reported", which is allowed for a draft. */
export function valueProblem(raw: string, unit: string | null): string | null {
  if (raw.trim() === '') return null
  const n = Number(raw)
  if (!Number.isFinite(n)) return 'v.number'
  if (n < 0) return 'v.notNegative'
  if (unit === 'percent' && n > 100) return 'v.percent'
  if ((unit === 'count' || unit === 'days') && !Number.isInteger(n)) return 'v.wholeNumber'
  return null
}

/** Months that have started, newest first: you can't report on a month that hasn't begun. */
export const reportableMonths = (ms: Month[], today = todayIso()) => ms.filter(m => m.start_date <= today).sort((a, b) => b.start_date.localeCompare(a.start_date))

type Ctx = { clientId: string; month: Month; siteId: string; programId: string | null }
/**
 * Saves one school's month: each indicator with a number is added or updated with the chosen status.
 * Draft keeps it editable; submitted sends it for review; verified locks it.
 */
export async function saveMonth(entries: { indicator: Indicator; raw: string; note: string; existing: Value | null }[], status: 'draft' | 'submitted' | 'verified' | 'rejected', c: Ctx) {
  const changes: Change[] = []
  for (const { indicator, raw, note, existing } of entries) {
    const value = raw.trim() === '' ? null : Number(raw)
    if (existing) changes.push({ table: 'indicator_value', op: 'update', row: { id: existing.id, value, note: note.trim() || null, status, collected_on: todayIso() } })
    else if (value != null) changes.push({ table: 'indicator_value', op: 'insert', row: { id: uuid(), client_id: c.clientId, indicator_id: indicator.id, time_period_id: c.month.id,
      measured_on: c.month.end_date, collected_on: todayIso(), program_id: indicator.program_id ?? c.programId, site_id: c.siteId, value, source: 'manual_entry', status, note: note.trim() || null } })
  }
  if (changes.length) await saveRows(changes)
  track('indicator_values_saved', { status, values: changes.length, online: navigator.onLine, offline_mode: OFFLINE })
  return changes.length
}
