import { z } from 'zod'
import { saveRows, todayIso, uuid, type Change } from './store'
import { OFFLINE } from './powersync'
import { track } from './analytics'

export type Session = {
  id: string; client_id: string; program_id: string | null; cohort_id: string | null; site_id: string | null; session_type: string | null
  topic: string | null; subject_id: string | null; planned_on: string | null; held_on: string | null; status: string; cancel_reason: string | null
  duration_minutes: number | null; mode: string | null; headcount: number | null
}
export type Attendance = { id: string; session_id: string; person_id: string; status: string | null; reason: string | null }

/** Marks that count as being there, for the session's headcount. */
export const COUNTS_AS_THERE = new Set(['present', 'late', 'partial'])

/** Data-entry rules for a session (messages are i18n keys). Attendance is checked separately: everyone on the roster needs a mark. */
export const sessionSchema = z.object({
  cohort_id: z.string().min(1, 'v.class'),
  status: z.string().min(1, 'v.sessionStatus'),
  date: z.string().min(1, 'v.sessionDate'),
  topic: z.string().trim().optional(),
  subject_id: z.string().optional(),
  mode: z.string().optional(),
  duration_minutes: z.string().optional().refine(v => !v || (/^\d+$/.test(v) && +v >= 5 && +v <= 480), 'v.duration'),
  cancel_reason: z.string().trim().optional(),
}).superRefine((v, ctx) => {
  const add = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message })
  if (v.status === 'held') {
    if (v.date > todayIso()) add('date', 'v.heldFuture')
    if (!v.topic || v.topic.length < 2) add('topic', 'v.topic')
  }
  if ((v.status === 'cancelled' || v.status === 'rescheduled') && !v.cancel_reason) add('cancel_reason', 'v.cancelReason')
})
export type SessionForm = z.infer<typeof sessionSchema>

type Ctx = { clientId: string; programId: string | null; siteId: string | null }

/** Saves the session and its attendance marks together: new marks are added, changed ones updated, none deleted. */
export async function saveSession(form: SessionForm, marks: Record<string, string>, existing: { session: Session | null; attendance: Attendance[] }, c: Ctx) {
  const id = existing.session?.id ?? uuid()
  const held = form.status === 'held'
  const headcount = held ? Object.values(marks).filter(m => COUNTS_AS_THERE.has(m)).length : null
  const row = {
    id, client_id: c.clientId, program_id: c.programId, cohort_id: form.cohort_id, site_id: c.siteId, session_type: existing.session?.session_type ?? 'class',
    topic: form.topic || null, subject_id: form.subject_id || null, mode: form.mode || null,
    duration_minutes: form.duration_minutes ? +form.duration_minutes : null,
    planned_on: existing.session?.planned_on ?? form.date, held_on: held ? form.date : null, status: form.status,
    cancel_reason: held ? null : form.cancel_reason || null, headcount,
  }
  const changes: Change[] = [{ table: 'session', op: existing.session ? 'update' : 'insert', row }]
  if (held) {
    const before = new Map(existing.attendance.map(a => [a.person_id, a]))
    for (const [person_id, status] of Object.entries(marks)) {
      const prev = before.get(person_id)
      if (!prev) changes.push({ table: 'attendance', op: 'insert', row: { id: uuid(), client_id: c.clientId, session_id: id, person_id, status, attended_on: form.date, cohort_id: form.cohort_id, site_id: c.siteId } })
      else if (prev.status !== status || existing.session?.held_on !== form.date) changes.push({ table: 'attendance', op: 'update', row: { id: prev.id, status, attended_on: form.date } })
    }
  }
  await saveRows(changes)
  track('session_saved', { status: form.status, new: !existing.session, students_marked: held ? Object.keys(marks).length : 0, online: navigator.onLine, offline_mode: OFFLINE })
  return id
}
