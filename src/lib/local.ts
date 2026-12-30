import { useMemo } from 'react'
import { useQuery } from '@powersync/react'
import { db, useHasSynced } from './powersync'
import { mergeAllowed } from './allowed'
import type { Cohort, EnrollmentRow, Lang, Option, Period, Site } from './data'
import type { EnrollmentForm, Existing } from './enrollment'

/** Reads from the on-device copy (offline mode). Shapes match the online queries in data.ts. */

type AllowedRow = { list_name: string; value: string; label_en: string; label_hi: string | null; label_ta: string | null; label_as: string | null; sort_order: number | null; client_id: string | null; is_active: number | null }

export function useAllowedValuesLocal(lists: string[], lang: Lang) {
  const synced = useHasSynced()
  const q = useQuery<AllowedRow>(
    `SELECT list_name, value, label_en, label_hi, label_ta, label_as, sort_order, client_id, is_active FROM allowed_value
     WHERE list_name IN (SELECT value FROM json_each(?)) ORDER BY sort_order`, [JSON.stringify(lists)])
  const merged = useMemo(() => mergeAllowed(q.data ?? []), [q.data])
  const options = (list: string): Option[] => merged.filter(r => r.list_name === list)
    .map(r => ({ value: r.value, label: (lang !== 'en' && r[`label_${lang}`]) || r.label_en }))
  const label = (list: string, value: string | null | undefined) => value ? options(list).find(o => o.value === value)?.label ?? value : '—'
  return { data: merged, isLoading: q.isLoading || !synced, error: q.error ?? null, options, label }
}

export function useSetupLocal(clientId: string | undefined) {
  const id = clientId ?? ''
  const synced = useHasSynced()
  const periods = useQuery<Period>('SELECT id, name, period_type, start_date, end_date FROM time_period WHERE client_id = ? ORDER BY start_date', [id])
  const sites = useQuery<Site>(`SELECT id, name FROM site WHERE client_id = ? AND status = 'active' ORDER BY name`, [id])
  const cohorts = useQuery<Cohort>('SELECT id, name, site_id, grade, time_period_id, program_id FROM cohort WHERE client_id = ? ORDER BY name', [id])
  const programs = useQuery<{ id: string; name: string }>('SELECT id, name FROM program WHERE client_id = ? ORDER BY name', [id])
  const data = useMemo(() => {
    const p = periods.data ?? []
    const today = new Date().toISOString().slice(0, 10)
    const years = p.filter(x => x.period_type === 'academic_year')
    const currentYear = years.find(x => x.start_date <= today && today <= x.end_date) ?? years.at(-1) ?? null
    return { periods: p, years, currentYear, sites: sites.data ?? [], cohorts: cohorts.data ?? [], programs: programs.data ?? [] }
  }, [periods.data, sites.data, cohorts.data, programs.data])
  const isLoading = !synced || periods.isLoading || sites.isLoading || cohorts.isLoading || programs.isLoading
  return { data: isLoading ? undefined : data, isLoading, error: periods.error ?? sites.error ?? cohorts.error ?? programs.error ?? null }
}

type FlatEnrollment = { id: string; status: string; stage: string; grade: string | null; enrolled_on: string | null; cohort_id: string | null
  pid: string; external_id: string | null; gender: string | null; birth_year: number | null; site_id: string | null; full_name: string | null }

export function useEnrollmentsLocal(clientId: string | undefined, periodId: string | undefined) {
  const synced = useHasSynced()
  const q = useQuery<FlatEnrollment>(
    `SELECT e.id, e.status, e.stage, e.grade, e.enrolled_on, e.cohort_id, p.id AS pid, p.external_id, p.gender, p.birth_year, p.site_id, pii.full_name
     FROM enrollment e JOIN person p ON p.id = e.person_id LEFT JOIN person_pii pii ON pii.id = p.id
     WHERE e.client_id = ? AND e.time_period_id = ? AND e.role = 'beneficiary' ORDER BY e.enrolled_on DESC`, [clientId ?? '', periodId ?? ''])
  const data = useMemo(() => (q.data ?? []).map((r): EnrollmentRow => ({
    id: r.id, status: r.status, stage: r.stage, grade: r.grade, enrolled_on: r.enrolled_on, cohort_id: r.cohort_id,
    person: { id: r.pid, external_id: r.external_id, gender: r.gender, birth_year: r.birth_year, site_id: r.site_id, person_pii: { full_name: r.full_name } },
  })), [q.data])
  const isLoading = q.isLoading || !synced
  return { data: isLoading ? undefined : data, isLoading, error: q.error ?? null }
}

/** Same result as the online loadParticipant in Participant.tsx. */
export async function loadParticipantLocal(personId: string) {
  const d = db!
  const person = await d.getOptional<any>(`SELECT p.id, p.external_id, p.gender, p.birth_year, p.site_id, p.created_at, p.created_by, p.updated_at, p.last_updated_by,
    pii.full_name, pii.date_of_birth, pii.address, pii.disability_status FROM person p LEFT JOIN person_pii pii ON pii.id = p.id WHERE p.id = ?`, [personId])
  const rel = await d.getOptional<any>(`SELECT r.id, r.relationship_type, g.id AS gid, g.full_name, g.phone FROM person_relationship r
    LEFT JOIN person_pii g ON g.id = r.related_person_id WHERE r.person_id = ? AND r.is_primary_caregiver = 1 LIMIT 1`, [personId])
  const enr = await d.getAll<any>(`SELECT e.*, tp.name AS period_name FROM enrollment e LEFT JOIN time_period tp ON tp.id = e.time_period_id
    WHERE e.person_id = ? AND e.role = 'beneficiary' ORDER BY e.enrolled_on DESC`, [personId])
  const changes = enr.length ? await d.getAll<any>(`SELECT * FROM enrollment_status_change WHERE enrollment_id IN (SELECT value FROM json_each(?))`, [JSON.stringify(enr.map(e => e.id))]) : []
  return {
    person: person && { id: person.id, external_id: person.external_id, gender: person.gender, birth_year: person.birth_year, site_id: person.site_id,
      created_at: person.created_at, created_by: person.created_by, updated_at: person.updated_at, last_updated_by: person.last_updated_by,
      person_pii: { full_name: person.full_name, date_of_birth: person.date_of_birth, address: person.address, disability_status: person.disability_status } },
    rel: rel && { id: rel.id, relationship_type: rel.relationship_type, related: rel.gid ? { id: rel.gid, person_pii: { full_name: rel.full_name, phone: rel.phone } } : null },
    enrollments: enr.map(e => ({ ...e, consent_given: e.consent_given === 1, time_period: { name: e.period_name },
      enrollment_status_change: changes.filter(c => c.enrollment_id === e.id) })),
  }
}

/** The signed-in person's IDS account from the device copy, for starting up without a connection. */
export async function loadAppUserLocal(authUserId: string) {
  const u = await db!.getOptional<any>(`SELECT u.id, u.client_id, u.display_name, c.name AS client_name FROM app_user u LEFT JOIN client c ON c.id = u.client_id
    WHERE u.auth_user_id = ? AND u.status = 'active' LIMIT 1`, [authUserId])
  if (!u) return null
  const roles = await db!.getAll<{ name: string }>(`SELECT r.name FROM user_role ur JOIN app_role r ON r.id = ur.role_id WHERE ur.app_user_id = ?`, [u.id])
  return { id: u.id, client_id: u.client_id, display_name: u.display_name, client_name: u.client_name ?? '', roles: roles.map(r => r.name) }
}

// ---------- writes: one local transaction each, uploaded in order when online ----------

const now = () => new Date().toISOString()
const today = () => now().slice(0, 10)
const nz = (v?: string | null) => (v && v.trim() !== '' ? v.trim() : null)
type Ctx = { clientId: string; yearId: string; cohorts: Cohort[] }
const findCohort = (c: Ctx, site: string, grade: string) => c.cohorts.find(x => x.site_id === site && x.grade === grade && x.time_period_id === c.yearId) ?? null

function insert(tx: { execute: (sql: string, p?: unknown[]) => Promise<unknown> }, table: string, row: Record<string, unknown>) {
  const cols = Object.keys(row)
  return tx.execute(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, cols.map(k => row[k]))
}
function update(tx: { execute: (sql: string, p?: unknown[]) => Promise<unknown> }, table: string, id: string, row: Record<string, unknown>) {
  const cols = Object.keys(row)
  return tx.execute(`UPDATE ${table} SET ${cols.map(c => `${c} = ?`).join(', ')} WHERE id = ?`, [...cols.map(k => row[k]), id])
}
const guardianRows = (pid: string, f: EnrollmentForm, clientId: string) => {
  const gid = crypto.randomUUID()
  return [
    ['person', { id: gid, client_id: clientId, gender: f.guardian_relationship === 'mother' ? 'female' : f.guardian_relationship === 'father' ? 'male' : null, status: 'active', site_id: f.site_id }],
    ['person_pii', { id: gid, person_id: gid, client_id: clientId, full_name: f.guardian_name!.trim(), phone: nz(f.guardian_phone), address: nz(f.address) }],
    ['person_relationship', { id: crypto.randomUUID(), client_id: clientId, person_id: pid, related_person_id: gid, relationship_type: f.guardian_relationship, is_primary_caregiver: 1, verification_status: 'unverified' }],
  ] as const
}

export async function createEnrollmentLocal(f: EnrollmentForm, c: Ctx) {
  const pid = crypto.randomUUID(), eid = crypto.randomUUID()
  const cohort = findCohort(c, f.site_id, f.grade)
  await db!.writeTransaction(async tx => {
    await insert(tx, 'person', { id: pid, client_id: c.clientId, external_id: nz(f.external_id), gender: f.gender, birth_year: Number(f.date_of_birth.slice(0, 4)), site_id: f.site_id, status: 'active' })
    await insert(tx, 'person_pii', { id: pid, person_id: pid, client_id: c.clientId, full_name: f.full_name.trim(), date_of_birth: f.date_of_birth, address: nz(f.address), disability_status: nz(f.disability_status) })
    if (nz(f.guardian_name)) for (const [table, row] of guardianRows(pid, f, c.clientId)) await insert(tx, table, row)
    await insert(tx, 'enrollment', { id: eid, client_id: c.clientId, person_id: pid, program_id: cohort?.program_id ?? null, cohort_id: cohort?.id ?? null,
      time_period_id: c.yearId, role: 'beneficiary', grade: f.grade, stage: f.stage, status: f.status, enrolled_on: nz(f.enrolled_on), exited_on: nz(f.exited_on),
      exit_reason: nz(f.exit_reason), consent_given: f.consent_given ? 1 : 0, consent_on: nz(f.consent_on), consent_by: nz(f.consent_by),
      consent_purpose: 'Program participation and progress tracking' })
    await insert(tx, 'enrollment_status_change', { id: crypto.randomUUID(), client_id: c.clientId, enrollment_id: eid, field: 'stage', from_value: null, to_value: f.stage, changed_on: nz(f.enrolled_on) ?? today() })
  })
  return pid
}

export async function updateEnrollmentLocal(f: EnrollmentForm, x: Existing, c: Ctx) {
  const cohort = findCohort(c, f.site_id, f.grade)
  await db!.writeTransaction(async tx => {
    await update(tx, 'person', x.personId, { external_id: nz(f.external_id), gender: f.gender, birth_year: Number(f.date_of_birth.slice(0, 4)), site_id: f.site_id })
    await update(tx, 'person_pii', x.personId, { full_name: f.full_name.trim(), date_of_birth: f.date_of_birth, address: nz(f.address), disability_status: nz(f.disability_status) })
    if (x.guardianId && nz(f.guardian_name)) {
      await update(tx, 'person_pii', x.guardianId, { full_name: f.guardian_name!.trim(), phone: nz(f.guardian_phone) })
      if (x.relationshipId) await update(tx, 'person_relationship', x.relationshipId, { relationship_type: f.guardian_relationship })
    } else if (!x.guardianId && nz(f.guardian_name)) for (const [table, row] of guardianRows(x.personId, f, c.clientId)) await insert(tx, table, row)
    await update(tx, 'enrollment', x.enrollmentId, { cohort_id: cohort?.id ?? null, program_id: cohort?.program_id ?? null, grade: f.grade, stage: f.stage, status: f.status,
      enrolled_on: nz(f.enrolled_on), exited_on: f.status === 'active' ? null : nz(f.exited_on), exit_reason: f.status === 'active' ? null : nz(f.exit_reason),
      consent_given: f.consent_given ? 1 : 0, consent_on: nz(f.consent_on), consent_by: nz(f.consent_by) })
    if (x.stage !== f.stage) await insert(tx, 'enrollment_status_change', { id: crypto.randomUUID(), client_id: c.clientId, enrollment_id: x.enrollmentId, field: 'stage', from_value: x.stage, to_value: f.stage, changed_on: today() })
    if (x.status !== f.status) await insert(tx, 'enrollment_status_change', { id: crypto.randomUUID(), client_id: c.clientId, enrollment_id: x.enrollmentId, field: 'status', from_value: x.status, to_value: f.status, changed_on: nz(f.exited_on) ?? today(), reason: nz(f.exit_reason) })
  })
}
