import { z } from 'zod'
import { ids } from './supabase'
import type { Cohort } from './data'
import { OFFLINE } from './powersync'
import { createEnrollmentLocal, updateEnrollmentLocal } from './local'
import { track } from './analytics'

const today = () => new Date().toISOString().slice(0, 10)
const ageOn = (dob: string, on: string) => {
  const a = new Date(dob), b = new Date(on)
  return b.getFullYear() - a.getFullYear() - (b < new Date(b.getFullYear(), a.getMonth(), a.getDate()) ? 1 : 0)
}

/** Data-entry rules live here, in the form, not in the database (see the product spec). Messages are i18n keys. */
export const enrollmentSchema = z.object({
  full_name: z.string().trim().min(2, 'v.fullName'),
  gender: z.string().min(1, 'v.gender'),
  date_of_birth: z.string().min(1, 'v.dob').refine(d => d <= today(), 'v.dobFuture'),
  external_id: z.string().trim().optional(),
  address: z.string().trim().optional(),
  disability_status: z.string().optional(),
  guardian_name: z.string().trim().optional(),
  guardian_relationship: z.string().optional(),
  guardian_phone: z.string().trim().optional().refine(v => !v || /^[6-9]\d{9}$/.test(v), 'v.phone'),
  site_id: z.string().min(1, 'v.site'),
  grade: z.string().min(1, 'v.grade'),
  stage: z.string().min(1, 'v.stage'),
  status: z.string().min(1),
  enrolled_on: z.string().optional(),
  exited_on: z.string().optional(),
  exit_reason: z.string().trim().optional(),
  consent_given: z.boolean(),
  consent_on: z.string().optional(),
  consent_by: z.string().optional(),
}).superRefine((v, ctx) => {
  const add = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message })
  const minor = v.date_of_birth ? ageOn(v.date_of_birth, today()) < 18 : false
  if (v.date_of_birth && ageOn(v.date_of_birth, today()) > 100) add('date_of_birth', 'v.dobOld')
  if (minor && !v.guardian_name) add('guardian_name', 'v.guardianMinor')
  if (v.guardian_name && !v.guardian_relationship) add('guardian_relationship', 'v.relationship')
  if (v.stage === 'enrolled') {
    if (!v.enrolled_on) add('enrolled_on', 'v.enrolledOn')
    else if (v.enrolled_on > today()) add('enrolled_on', 'v.enrolledFuture')
  }
  if (v.status !== 'active') {
    if (!v.exited_on) add('exited_on', 'v.exitedOn')
    else if (v.enrolled_on && v.exited_on < v.enrolled_on) add('exited_on', 'v.exitedBefore')
    if (v.status === 'dropped_out' && !v.exit_reason) add('exit_reason', 'v.reason')
  }
  if (!v.consent_given) add('consent_given', 'v.consent')
  else {
    if (!v.consent_on) add('consent_on', 'v.consentOn')
    if (!v.consent_by) add('consent_by', 'v.consentBy')
    if (minor && v.consent_by === 'self') add('consent_by', 'v.consentMinor')
  }
})
export type EnrollmentForm = z.infer<typeof enrollmentSchema>

export const emptyForm = (): EnrollmentForm => ({
  full_name: '', gender: '', date_of_birth: '', external_id: '', address: '', disability_status: '',
  guardian_name: '', guardian_relationship: '', guardian_phone: '', site_id: '', grade: '', stage: 'enrolled', status: 'active',
  enrolled_on: today(), exited_on: '', exit_reason: '', consent_given: false, consent_on: today(), consent_by: 'parent_guardian',
})

const nz = (v?: string | null) => (v && v.trim() !== '' ? v.trim() : null)
function check(r: { error: { message: string } | null }) { if (r.error) throw new Error(r.error.message) }

type Ctx = { clientId: string; yearId: string; cohorts: Cohort[] }
const findCohort = (c: Ctx, site: string, grade: string) =>
  c.cohorts.find(x => x.site_id === site && x.grade === grade && x.time_period_id === c.yearId) ?? null

/** Saves a new individual and their enrollment. The ids are made here so each insert needs no read-back. */
export async function createEnrollment(f: EnrollmentForm, c: Ctx) {
  track('enrollment_created', { offline_mode: OFFLINE, online: navigator.onLine })
  if (OFFLINE) return createEnrollmentLocal(f, c)
  const pid = crypto.randomUUID(), eid = crypto.randomUUID()
  const cohort = findCohort(c, f.site_id, f.grade)
  check(await ids().from('person').insert({ id: pid, client_id: c.clientId, external_id: nz(f.external_id), gender: f.gender,
    birth_year: Number(f.date_of_birth.slice(0, 4)), site_id: f.site_id, status: 'active' }))
  check(await ids().from('person_pii').insert({ person_id: pid, client_id: c.clientId, full_name: f.full_name.trim(),
    date_of_birth: f.date_of_birth, address: nz(f.address), disability_status: nz(f.disability_status) }))
  if (nz(f.guardian_name)) await addGuardian(pid, f, c.clientId)
  check(await ids().from('enrollment').insert({ id: eid, client_id: c.clientId, person_id: pid, program_id: cohort?.program_id ?? null,
    cohort_id: cohort?.id ?? null, time_period_id: c.yearId, role: 'beneficiary', grade: f.grade, stage: f.stage, status: f.status,
    enrolled_on: nz(f.enrolled_on), exited_on: nz(f.exited_on), exit_reason: nz(f.exit_reason),
    consent_given: f.consent_given, consent_on: nz(f.consent_on), consent_by: nz(f.consent_by),
    consent_purpose: 'Program participation and progress tracking' }))
  check(await ids().from('enrollment_status_change').insert({ client_id: c.clientId, enrollment_id: eid, field: 'stage',
    from_value: null, to_value: f.stage, changed_on: nz(f.enrolled_on) ?? today() }))
  return pid
}

async function addGuardian(pid: string, f: EnrollmentForm, clientId: string) {
  const gid = crypto.randomUUID()
  check(await ids().from('person').insert({ id: gid, client_id: clientId, gender: f.guardian_relationship === 'mother' ? 'female' : f.guardian_relationship === 'father' ? 'male' : null, status: 'active', site_id: f.site_id }))
  check(await ids().from('person_pii').insert({ person_id: gid, client_id: clientId, full_name: f.guardian_name!.trim(), phone: nz(f.guardian_phone), address: nz(f.address) }))
  check(await ids().from('person_relationship').insert({ client_id: clientId, person_id: pid, related_person_id: gid,
    relationship_type: f.guardian_relationship, is_primary_caregiver: true, verification_status: 'unverified' }))
}

export type Existing = { personId: string; enrollmentId: string; guardianId: string | null; relationshipId: string | null; stage: string; status: string }

/** Updates an individual's details and their enrollment for the year; stage and status changes are kept as history. */
export async function updateEnrollment(f: EnrollmentForm, x: Existing, c: Ctx) {
  track('enrollment_updated', { offline_mode: OFFLINE, online: navigator.onLine, status_changed: x.status !== f.status })
  if (OFFLINE) return updateEnrollmentLocal(f, x, c)
  const cohort = findCohort(c, f.site_id, f.grade)
  check(await ids().from('person').update({ external_id: nz(f.external_id), gender: f.gender,
    birth_year: Number(f.date_of_birth.slice(0, 4)), site_id: f.site_id }).eq('id', x.personId))
  check(await ids().from('person_pii').update({ full_name: f.full_name.trim(), date_of_birth: f.date_of_birth,
    address: nz(f.address), disability_status: nz(f.disability_status) }).eq('person_id', x.personId))
  if (x.guardianId && nz(f.guardian_name)) {
    check(await ids().from('person_pii').update({ full_name: f.guardian_name!.trim(), phone: nz(f.guardian_phone) }).eq('person_id', x.guardianId))
    if (x.relationshipId) check(await ids().from('person_relationship').update({ relationship_type: f.guardian_relationship }).eq('id', x.relationshipId))
  } else if (!x.guardianId && nz(f.guardian_name)) await addGuardian(x.personId, f, c.clientId)
  check(await ids().from('enrollment').update({ cohort_id: cohort?.id ?? null, program_id: cohort?.program_id ?? null, grade: f.grade,
    stage: f.stage, status: f.status, enrolled_on: nz(f.enrolled_on), exited_on: f.status === 'active' ? null : nz(f.exited_on),
    exit_reason: f.status === 'active' ? null : nz(f.exit_reason), consent_given: f.consent_given, consent_on: nz(f.consent_on),
    consent_by: nz(f.consent_by) }).eq('id', x.enrollmentId))
  const changes = [
    x.stage !== f.stage && { field: 'stage', from_value: x.stage, to_value: f.stage, changed_on: today() },
    x.status !== f.status && { field: 'status', from_value: x.status, to_value: f.status, changed_on: nz(f.exited_on) ?? today(), reason: nz(f.exit_reason) },
  ].filter(Boolean) as Record<string, unknown>[]
  if (changes.length) check(await ids().from('enrollment_status_change').insert(changes.map(ch => ({ ...ch, client_id: c.clientId, enrollment_id: x.enrollmentId }))))
}
