import { useMemo } from 'react'
import { z } from 'zod'
import { saveRows, todayIso, useRows, uuid, type Change } from './store'
import { OFFLINE } from './powersync'
import { track } from './analytics'

/**
 * Staff are people too: a staff member is a person with a staff enrollment in the program (role "staff"), so the same
 * person record can be a session facilitator, a case contact or a sign-in's owner. Their assignments say where and with
 * whom they work: a school, a class, a subject, from a start date to an end date. Ending an assignment sets its end date;
 * nothing is deleted.
 */

export type Assignment = { id: string; person_id: string; assignment_role: string; program_id: string | null; cohort_id: string | null; site_id: string | null
  subject_id: string | null; time_period_id: string | null; start_date: string; end_date: string | null }
type Enr = { id: string; person_id: string; program_id: string | null; role: string; status: string; enrolled_on: string | null; exited_on: string | null; exit_reason: string | null }
type Person = { id: string; gender: string | null; site_id: string | null; status: string | null; external_id: string | null }
type Pii = { id?: string; person_id: string; full_name: string | null; phone: string | null; email: string | null }
export type StaffUser = { id: string; display_name: string; email: string | null; status: string; person_id: string | null; attributes: { system?: boolean } | null }

export type StaffMember = { enrollment: Enr; person: Person; name: string; phone: string | null; email: string | null; active: boolean
  assignments: Assignment[]; current: Assignment[]; user: StaffUser | null }

/** True if the assignment is running on `on` (today by default). */
export const isCurrent = (a: Assignment, on = todayIso()) => a.start_date <= on && (!a.end_date || a.end_date >= on)

export function useStaff(clientId: string | undefined) {
  const on = !!clientId
  const enr = useRows<Enr>('enrollment', { client_id: clientId, role: 'staff' }, { enabled: on })
  const people = useRows<Person>('person', { client_id: clientId }, { enabled: on })
  const pii = useRows<Pii>('person_pii', { client_id: clientId }, { enabled: on })
  const asg = useRows<Assignment>('assignment', { client_id: clientId }, { enabled: on })
  const users = useRows<StaffUser>('app_user', { client_id: clientId }, { enabled: on })
  const data = useMemo(() => {
    if (!enr.data || !people.data || !pii.data || !asg.data) return undefined
    const p = new Map(people.data.map(x => [x.id, x]))
    const n = new Map(pii.data.map(x => [x.person_id ?? x.id!, x]))
    const today = todayIso()
    return enr.data.filter(e => p.has(e.person_id)).map((e): StaffMember => {
      const mine = asg.data!.filter(a => a.person_id === e.person_id).sort((a, b) => b.start_date.localeCompare(a.start_date))
      return {
        enrollment: e, person: p.get(e.person_id)!, name: n.get(e.person_id)?.full_name ?? '', phone: n.get(e.person_id)?.phone ?? null, email: n.get(e.person_id)?.email ?? null,
        active: e.status === 'active', assignments: mine, current: mine.filter(a => isCurrent(a, today)),
        user: (users.data ?? []).find(u => u.person_id === e.person_id) ?? null,
      }
    }).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name))
  }, [enr.data, people.data, pii.data, asg.data, users.data])
  const isLoading = enr.isLoading || people.isLoading || pii.isLoading || asg.isLoading
  return { data, isLoading, error: enr.error ?? people.error ?? pii.error ?? asg.error ?? null, users: users.data ?? [], assignments: asg.data ?? [] }
}

export const staffSchema = z.object({
  full_name: z.string().trim().min(2, 'v.name'),
  phone: z.string().trim().refine(v => !v || /^[6-9]\d{9}$/.test(v), 'v.phone'),
  email: z.string().trim().refine(v => !v || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), 'v.email'),
  gender: z.string(),
  site_id: z.string(),
  joined_on: z.string().min(1, 'v.date').refine(v => v <= todayIso(), 'v.notFuture'),
  user_id: z.string(),
})
export type StaffForm = z.infer<typeof staffSchema>

/** Adds a staff member: their person record, their name and contact details (kept with other personal data), and a staff enrollment. */
export async function addStaff(f: StaffForm, c: { clientId: string; programId: string | null }) {
  const { pid, changes } = staffChanges(f, c)
  if (f.user_id) changes.push({ table: 'app_user', op: 'update', row: { id: f.user_id, person_id: pid } })
  await saveRows(changes)
  track('staff_added', { linked_user: !!f.user_id, offline_mode: OFFLINE })
  return pid
}

/** The rows that make someone a staff member, for saving together with other changes (such as a new sign-in). */
export function staffChanges(f: Pick<StaffForm, 'full_name' | 'phone' | 'email' | 'gender' | 'site_id' | 'joined_on'>, c: { clientId: string; programId: string | null }) {
  const pid = uuid()
  const changes: Change[] = [
    { table: 'person', op: 'insert', row: { id: pid, client_id: c.clientId, gender: f.gender || null, site_id: f.site_id || null, status: 'active', attributes: { staff: true } } },
    { table: 'person_pii', op: 'insert', row: { id: pid, client_id: c.clientId, full_name: f.full_name.trim(), phone: f.phone.trim() || null, email: f.email.trim() || null } },
    { table: 'enrollment', op: 'insert', row: { id: uuid(), client_id: c.clientId, person_id: pid, program_id: c.programId, role: 'staff', stage: 'enrolled', status: 'active', enrolled_on: f.joined_on } },
  ]
  return { pid, changes }
}

export async function updateStaff(m: StaffMember, f: StaffForm & { status: string; left_on: string }) {
  const leaving = f.status !== 'active' && m.active
  const changes: Change[] = [
    { table: 'person', op: 'update', row: { id: m.person.id, gender: f.gender || null, site_id: f.site_id || null } },
    { table: 'person_pii', op: 'update', row: { id: m.person.id, full_name: f.full_name.trim(), phone: f.phone.trim() || null, email: f.email.trim() || null } },
    { table: 'enrollment', op: 'update', row: { id: m.enrollment.id, enrolled_on: f.joined_on, status: f.status, exited_on: f.status === 'active' ? null : f.left_on || todayIso() } },
  ]
  // Someone who leaves stops holding their assignments on the day they leave.
  if (leaving) for (const a of m.current) changes.push({ table: 'assignment', op: 'update', row: { id: a.id, end_date: f.left_on || todayIso() } })
  const was = m.user?.id ?? ''
  if (f.user_id !== was) {
    if (was) changes.push({ table: 'app_user', op: 'update', row: { id: was, person_id: null } })
    if (f.user_id) changes.push({ table: 'app_user', op: 'update', row: { id: f.user_id, person_id: m.person.id } })
  }
  await saveRows(changes)
  track('staff_updated', { left: leaving, offline_mode: OFFLINE })
}

export const assignmentSchema = z.object({
  assignment_role: z.string().min(1, 'v.role'),
  site_id: z.string().min(1, 'v.school'),
  cohort_id: z.string(),
  subject_id: z.string(),
  start_date: z.string().min(1, 'v.date'),
  end_date: z.string(),
}).refine(a => !a.end_date || a.end_date >= a.start_date, { message: 'v.endBeforeStart', path: ['end_date'] })
export type AssignmentForm = z.infer<typeof assignmentSchema>

export async function addAssignment(personId: string, f: AssignmentForm, c: { clientId: string; programId: string | null; yearId: string | null }) {
  await saveRows([{ table: 'assignment', op: 'insert', row: { id: uuid(), client_id: c.clientId, person_id: personId, assignment_role: f.assignment_role,
    program_id: c.programId, site_id: f.site_id, cohort_id: f.cohort_id || null, subject_id: f.subject_id || null, time_period_id: f.cohort_id ? c.yearId : null,
    start_date: f.start_date, end_date: f.end_date || null } }])
  track('assignment_added', { role: f.assignment_role, with_class: !!f.cohort_id, offline_mode: OFFLINE })
}

export async function endAssignment(a: Assignment, on: string) {
  await saveRows([{ table: 'assignment', op: 'update', row: { id: a.id, end_date: on } }])
  track('assignment_ended', { offline_mode: OFFLINE })
}

/** Overlap: the same person already holds this role for the same class (or school, when no class) at some point in the new dates. */
export function overlaps(existing: Assignment[], f: AssignmentForm) {
  const end = f.end_date || '9999-12-31'
  return existing.find(a => a.assignment_role === f.assignment_role && a.site_id === f.site_id && (a.cohort_id ?? '') === (f.cohort_id || '')
    && a.start_date <= end && (a.end_date ?? '9999-12-31') >= f.start_date)
}
