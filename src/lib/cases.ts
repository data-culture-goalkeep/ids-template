import { z } from 'zod'
import { saveRows, todayIso, uuid, type Change } from './store'
import { OFFLINE } from './powersync'
import { track } from './analytics'

export type Case = {
  id: string; client_id: string; person_id: string; cohort_id: string | null; site_id: string | null; case_type: string | null; opened_on: string | null
  risk_level: string | null; status: string; closed_on: string | null; resolution_type: string | null; closure_reason: string | null
  attributes: { summary?: string } | null; created_by: string | null; owner_user_id: string | null
}
export type StaffUser = { id: string; display_name: string; status: string; attributes: { system?: boolean } | null }
/** Staff who can own a case: active app users, not the built-in system account. */
export const staffOptions = (users: StaffUser[] | undefined) => (users ?? []).filter(u => u.status === 'active' && !u.attributes?.system)
  .map(u => ({ value: u.id, label: u.display_name })).sort((a, b) => a.label.localeCompare(b.label))
export type FollowUp = { id: string; case_id: string; person_id: string | null; follow_up_type: string | null; due_on: string | null; done_on: string | null
  contact_status: string | null; outcome: string | null
  created_at: string | null; created_by?: string | null; updated_at?: string | null; last_updated_by?: string | null }

export const isOverdue = (f: FollowUp, today = todayIso()) => !f.done_on && !!f.due_on && f.due_on < today
export const daysBetween = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000)
/** The next follow-up still to do, earliest first. */
export const nextDue = (fs: FollowUp[]) => fs.filter(f => !f.done_on && f.due_on).sort((a, b) => a.due_on!.localeCompare(b.due_on!))[0] ?? null

// Data-entry rules (messages are i18n keys).
const notFuture = (v: string) => v <= todayIso()
export const openCaseSchema = z.object({
  person_id: z.string().min(1, 'v.student'),
  case_type: z.string().min(1, 'v.caseType'),
  risk_level: z.string().min(1, 'v.risk'),
  opened_on: z.string().min(1, 'v.openedOn').refine(notFuture, 'v.notFuture'),
  summary: z.string().trim().min(10, 'v.summary'),
  owner_user_id: z.string().min(1, 'v.owner'),
  next_due: z.string().optional(),
}).superRefine((v, ctx) => {
  if (v.next_due && v.next_due < v.opened_on) ctx.addIssue({ code: 'custom', path: ['next_due'], message: 'v.dueAfterOpened' })
})
export const followUpSchema = z.object({
  done_on: z.string().min(1, 'v.doneOn').refine(notFuture, 'v.notFuture'),
  contact_status: z.string().min(1, 'v.contact'),
  outcome: z.string().trim().min(5, 'v.outcome'),
  next_due: z.string().optional(),
}).superRefine((v, ctx) => {
  if (v.next_due && v.done_on && v.next_due <= v.done_on) ctx.addIssue({ code: 'custom', path: ['next_due'], message: 'v.dueAfterDone' })
})
export const closeSchema = z.object({
  resolution_type: z.string().min(1, 'v.resolution'),
  closure_reason: z.string().trim().min(3, 'v.closureReason'),
  closed_on: z.string().min(1, 'v.closedOn').refine(notFuture, 'v.notFuture'),
})
export type OpenCaseForm = z.infer<typeof openCaseSchema>
export type FollowUpForm = z.infer<typeof followUpSchema>
export type CloseForm = z.infer<typeof closeSchema>

const planned = (c: { id: string; client_id: string; person_id: string }, due: string): Change =>
  ({ table: 'follow_up', op: 'insert', row: { id: uuid(), client_id: c.client_id, person_id: c.person_id, case_id: c.id, follow_up_type: 'case', due_on: due } })

export async function openCase(f: OpenCaseForm, ctx: { clientId: string; cohortId: string | null; siteId: string | null }) {
  const row = { id: uuid(), client_id: ctx.clientId, person_id: f.person_id, cohort_id: ctx.cohortId, site_id: ctx.siteId, case_type: f.case_type,
    risk_level: f.risk_level, opened_on: f.opened_on, status: 'open', owner_user_id: f.owner_user_id, attributes: { summary: f.summary.trim() } }
  const changes: Change[] = [{ table: 'case', op: 'insert', row }]
  if (f.next_due) changes.push(planned(row, f.next_due))
  await saveRows(changes)
  track('case_opened', { case_type: f.case_type, risk_level: f.risk_level, online: navigator.onLine, offline_mode: OFFLINE })
  return row.id
}

/** Records a follow-up (filling in a planned one if given), books the next one, and moves a new case to "in progress". */
export async function logFollowUp(c: Case, f: FollowUpForm, plannedId: string | null) {
  const done = { done_on: f.done_on, contact_status: f.contact_status, outcome: f.outcome.trim() }
  const changes: Change[] = [plannedId
    ? { table: 'follow_up', op: 'update', row: { id: plannedId, ...done } }
    : { table: 'follow_up', op: 'insert', row: { id: uuid(), client_id: c.client_id, person_id: c.person_id, case_id: c.id, follow_up_type: 'case', due_on: f.done_on, ...done } }]
  if (f.next_due) changes.push(planned(c, f.next_due))
  if (c.status === 'open') changes.push({ table: 'case', op: 'update', row: { id: c.id, status: 'in_progress' } })
  await saveRows(changes)
  track('follow_up_logged', { contact_status: f.contact_status, planned: !!plannedId, next_booked: !!f.next_due, online: navigator.onLine, offline_mode: OFFLINE })
}

/** Corrects a follow-up that was already logged. The next planned follow-up is a separate entry, so it isn't touched. */
export async function updateFollowUp(id: string, f: FollowUpForm) {
  await saveRows([{ table: 'follow_up', op: 'update', row: { id, done_on: f.done_on, contact_status: f.contact_status, outcome: f.outcome.trim() } }])
  track('follow_up_updated', { contact_status: f.contact_status, online: navigator.onLine, offline_mode: OFFLINE })
}

export const updateCase = (c: Case, patch: { risk_level?: string; status?: string; owner_user_id?: string }) =>
  saveRows([{ table: 'case', op: 'update', row: { id: c.id, ...patch } }])

export async function closeCase(c: Case, f: CloseForm) {
  await saveRows([{ table: 'case', op: 'update', row: { id: c.id, status: 'closed', closed_on: f.closed_on, resolution_type: f.resolution_type, closure_reason: f.closure_reason.trim() } }])
  track('case_closed', { resolution_type: f.resolution_type, online: navigator.onLine, offline_mode: OFFLINE })
}
export const reopenCase = (c: Case) =>
  saveRows([{ table: 'case', op: 'update', row: { id: c.id, status: 'open', closed_on: null, resolution_type: null, closure_reason: null } }])
