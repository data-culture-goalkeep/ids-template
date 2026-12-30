import { z } from 'zod'
import { saveRows, todayIso, uuid, type Change } from './store'
import { OFFLINE } from './powersync'
import { track } from './analytics'

/**
 * Livelihood: employers post job openings; participants become candidates (a placement) and move through stages
 * from applied to joined; once someone joins, retention follow-ups are booked a set number of months later to check
 * they're still in work and what they earn. Stages only move forward or end (rejected, withdrawn, left); nothing is deleted.
 */

export type Opening = { id: string; employer_organisation_id: string; title: string; job_role: string | null; employment_type: string | null; openings_count: number | null
  monthly_pay_min: number | null; monthly_pay_max: number | null; requirements: string | null; opened_on: string | null; closes_on: string | null; status: string | null; program_id: string | null }
export type Placement = { id: string; person_id: string; job_opening_id: string | null; employer_organisation_id: string | null; enrollment_id: string | null; stage: string | null
  applied_on: string | null; offered_on: string | null; joined_on: string | null; left_on: string | null; exit_reason: string | null; job_role: string | null; monthly_pay: number | null
  attributes: { note?: string } | null; updated_at?: string }
export type JobFollowUp = { id: string; person_id: string | null; placement_id: string | null; follow_up_type: string; due_on: string | null; done_on: string | null; contact_status: string | null
  monthly_pay: number | null; job_role: string | null; employer_organisation_id: string | null; outcome: string | null; attributes: { still_employed?: boolean; months?: number; cancelled?: boolean } | null }
export type Employer = { id: string; name: string; org_type: string | null; roles: string[] | null; status: string | null }

/** Stages in order; the last three end a candidacy. */
export const ACTIVE_STAGES = ['applied', 'shortlisted', 'interviewed', 'offered', 'joined'] as const
export const END_STAGES = ['rejected', 'withdrawn', 'left'] as const
/** Where a candidate can go next from each stage. Joined people can only leave; ended ones stay ended. */
export function nextStages(stage: string | null): string[] {
  const i = ACTIVE_STAGES.indexOf((stage ?? 'applied') as typeof ACTIVE_STAGES[number])
  if (stage === 'joined') return ['left']
  if (i < 0) return []
  return [...ACTIVE_STAGES.slice(i + 1), 'rejected', 'withdrawn']
}
export const isEmployer = (o: Employer) => (Array.isArray(o.roles) ? o.roles : []).includes('employer')

export const openingSchema = z.object({
  employer_organisation_id: z.string().min(1, 'v.employer'),
  title: z.string().trim().min(3, 'v.jobTitle'),
  job_role: z.string(),
  employment_type: z.string().min(1, 'v.employmentType'),
  openings_count: z.string().refine(v => /^\d+$/.test(v) && +v >= 1 && +v <= 500, 'v.openings'),
  monthly_pay_min: z.string().refine(v => !v || (/^\d+$/.test(v) && +v <= 500000), 'v.pay'),
  monthly_pay_max: z.string().refine(v => !v || (/^\d+$/.test(v) && +v <= 500000), 'v.pay'),
  requirements: z.string(),
  opened_on: z.string().min(1, 'v.date'),
  closes_on: z.string(),
  status: z.string().min(1),
}).refine(f => !f.monthly_pay_min || !f.monthly_pay_max || +f.monthly_pay_max >= +f.monthly_pay_min, { message: 'v.payRange', path: ['monthly_pay_max'] })
  .refine(f => !f.closes_on || f.closes_on >= f.opened_on, { message: 'v.endBeforeStart', path: ['closes_on'] })
export type OpeningForm = z.infer<typeof openingSchema>
export const openingForm = (o: Opening | null): OpeningForm => ({
  employer_organisation_id: o?.employer_organisation_id ?? '', title: o?.title ?? '', job_role: o?.job_role ?? '', employment_type: o?.employment_type ?? 'full_time',
  openings_count: o?.openings_count != null ? String(o.openings_count) : '1', monthly_pay_min: o?.monthly_pay_min != null ? String(o.monthly_pay_min) : '',
  monthly_pay_max: o?.monthly_pay_max != null ? String(o.monthly_pay_max) : '', requirements: o?.requirements ?? '', opened_on: o?.opened_on ?? todayIso(),
  closes_on: o?.closes_on ?? '', status: o?.status ?? 'open',
})

export async function saveOpening(f: OpeningForm, existing: Opening | null, c: { clientId: string; programId: string | null }) {
  const id = existing?.id ?? uuid()
  const row = { id, employer_organisation_id: f.employer_organisation_id, title: f.title.trim(), job_role: f.job_role.trim() || null, employment_type: f.employment_type,
    openings_count: +f.openings_count, monthly_pay_min: f.monthly_pay_min ? +f.monthly_pay_min : null, monthly_pay_max: f.monthly_pay_max ? +f.monthly_pay_max : null,
    requirements: f.requirements.trim() || null, opened_on: f.opened_on, closes_on: f.closes_on || null, status: f.status }
  await saveRows([existing ? { table: 'job_opening', op: 'update', row } : { table: 'job_opening', op: 'insert', row: { ...row, client_id: c.clientId, program_id: c.programId } }])
  track('job_opening_saved', { new: !existing, offline_mode: OFFLINE })
  return id
}

export async function addCandidates(opening: Opening, people: { personId: string; enrollmentId: string | null }[], on: string, clientId: string) {
  await saveRows(people.map(p => ({ table: 'placement', op: 'insert' as const, row: { id: uuid(), client_id: clientId, person_id: p.personId, enrollment_id: p.enrollmentId,
    job_opening_id: opening.id, employer_organisation_id: opening.employer_organisation_id, stage: 'applied', applied_on: on, job_role: opening.job_role ?? opening.title } })))
  track('candidate_added', { n: people.length, offline_mode: OFFLINE })
}

export type MoveForm = { stage: string; on: string; monthly_pay: string; exit_reason: string; note: string }

/**
 * Moves a candidate to a stage and stamps the date it happened. Joining books the retention follow-ups (by default 1,
 * 3 and 6 months after the joining date); leaving marks the ones not yet done as no longer needed.
 */
export async function moveCandidate(p: Placement, f: MoveForm, c: { clientId: string; months: number[]; followUps: JobFollowUp[] }) {
  const row: Record<string, unknown> & { id: string } = { id: p.id, stage: f.stage, attributes: { ...(p.attributes ?? {}), ...(f.note.trim() ? { note: f.note.trim() } : {}) } }
  if (f.stage === 'offered') row.offered_on = f.on
  if (f.stage === 'joined') { row.joined_on = f.on; if (f.monthly_pay) row.monthly_pay = +f.monthly_pay; if (!p.offered_on) row.offered_on = f.on }
  if (f.stage === 'left') { row.left_on = f.on; row.exit_reason = f.exit_reason.trim() || null }
  if (f.stage === 'rejected' || f.stage === 'withdrawn') row.exit_reason = f.exit_reason.trim() || null
  const changes: Change[] = [{ table: 'placement', op: 'update', row }]
  if (f.stage === 'joined') for (const m of c.months) changes.push({ table: 'follow_up', op: 'insert', row: { id: uuid(), client_id: c.clientId, person_id: p.person_id,
    placement_id: p.id, follow_up_type: 'employment', due_on: addMonths(f.on, m), employer_organisation_id: p.employer_organisation_id, attributes: { months: m } } })
  if (f.stage === 'left') for (const x of c.followUps.filter(x => x.placement_id === p.id && !x.done_on))
    changes.push({ table: 'follow_up', op: 'update', row: { id: x.id, attributes: { ...(x.attributes ?? {}), cancelled: true } } })
  await saveRows(changes)
  track('placement_moved', { stage: f.stage, offline_mode: OFFLINE })
}

export const retentionSchema = z.object({
  done_on: z.string().min(1, 'v.date').refine(v => v <= todayIso(), 'v.notFuture'),
  contact_status: z.string().min(1, 'v.contact'),
  still_employed: z.string(),
  monthly_pay: z.string().refine(v => !v || (/^\d+$/.test(v) && +v <= 500000), 'v.pay'),
  outcome: z.string(),
}).refine(f => f.contact_status !== 'reached' || f.still_employed !== '', { message: 'v.stillEmployed', path: ['still_employed'] })
export type RetentionForm = z.infer<typeof retentionSchema>

/** Records a retention check. If they've left the job, the placement is closed as "left" on the check date. */
export async function logRetention(x: JobFollowUp, p: Placement | undefined, f: RetentionForm) {
  const reached = f.contact_status === 'reached'
  const changes: Change[] = [{ table: 'follow_up', op: 'update', row: { id: x.id, done_on: f.done_on, contact_status: f.contact_status,
    monthly_pay: reached && f.monthly_pay ? +f.monthly_pay : null, outcome: f.outcome.trim() || null,
    attributes: { ...(x.attributes ?? {}), ...(reached ? { still_employed: f.still_employed === 'yes' } : {}) } } }]
  if (reached && f.still_employed === 'no' && p && p.stage === 'joined') changes.push({ table: 'placement', op: 'update', row: { id: p.id, stage: 'left', left_on: f.done_on, exit_reason: f.outcome.trim() || null } })
  await saveRows(changes)
  track('retention_logged', { reached, still_employed: f.still_employed === 'yes', offline_mode: OFFLINE })
}

export function addMonths(iso: string, months: number) {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1 + months, 1))
  const last = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate()
  dt.setUTCDate(Math.min(d, last))
  return dt.toISOString().slice(0, 10)
}
export const payRange = (o: Opening) => o.monthly_pay_min == null && o.monthly_pay_max == null ? null
  : o.monthly_pay_min === o.monthly_pay_max || o.monthly_pay_max == null ? `₹${(o.monthly_pay_min ?? 0).toLocaleString('en-IN')}`
  : `₹${(o.monthly_pay_min ?? 0).toLocaleString('en-IN')}–${o.monthly_pay_max.toLocaleString('en-IN')}`

/** A retention check still to do: not done, not cancelled because the person left. */
export const isPending = (x: JobFollowUp) => !x.done_on && !x.attributes?.cancelled
