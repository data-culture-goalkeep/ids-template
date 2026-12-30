import { useStatus } from '@powersync/react'
import { column, PowerSyncDatabase, Schema, Table, UpdateType, type Authenticator, type CrudEntry, type MutationUploader } from '@powersync/web'
import { supabase } from './supabase'

/**
 * Offline mode: a copy of the signed-in client's data lives in SQLite on the device (PowerSync) and changes upload
 * through Supabase, where the usual row-level security applies. It switches on when VITE_POWERSYNC_URL is set;
 * without it the app reads and writes Supabase directly, as before.
 * What syncs is set in powersync/sync-config.yaml; the publication is in supabase/migrations.
 */
export const POWERSYNC_URL = import.meta.env.VITE_POWERSYNC_URL as string | undefined
export const OFFLINE = !!POWERSYNC_URL

const t = column.text, i = column.integer, r = column.real
const std = { attributes: t, source_system: t, created_at: t, created_by: t, updated_at: t, last_updated_by: t }

export const AppSchema = new Schema({
  allowed_value: new Table({ client_id: t, list_name: t, value: t, label_en: t, label_hi: t, label_ta: t, label_as: t, sort_order: i, is_active: i, ...std }, { indexes: { list: ['list_name'] } }),
  geographic_unit: new Table({ level: t, name: t, parent_id: t, lgd_code: t, client_id: t, ...std }),
  app_user: new Table({ client_id: t, auth_user_id: t, email: t, person_id: t, display_name: t, status: t, ...std }),
  user_role: new Table({ client_id: t, app_user_id: t, role_id: t, site_id: t, program_id: t, ...std }),
  client: new Table({ name: t, retain_pii_until: t, labels: t, ...std }),
  app_role: new Table({ client_id: t, name: t, description: t, ...std }),
  client_config: new Table({ client_id: t, setting_key: t, setting_value: t, ...std }),
  time_period: new Table({ client_id: t, name: t, period_type: t, parent_id: t, start_date: t, end_date: t, ...std }),
  program: new Table({ client_id: t, name: t, program_type: t, parent_id: t, start_date: t, end_date: t, fee_type: t, scheme_owner: t, eligibility: t, ...std }),
  site: new Table({ client_id: t, site_type: t, name: t, geographic_unit_id: t, organisation_id: t, udise_code: t, study_arm: t, status: t, latitude: r, longitude: r, ...std }),
  cohort: new Table({ client_id: t, name: t, program_id: t, site_id: t, parent_id: t, time_period_id: t, grade: t, section: t, subject_id: t, cycle: t, evaluation_arm: t, start_date: t, end_date: t, status: t, ...std }),
  person: new Table({ client_id: t, external_id: t, matching_key: t, gender: t, birth_year: i, site_id: t, household_id: t, status: t, ...std }, { indexes: { client: ['client_id'] } }),
  // person_pii is keyed by person_id in Postgres; the sync config adds it as id, which PowerSync requires.
  person_pii: new Table({ client_id: t, person_id: t, full_name: t, phone: t, email: t, date_of_birth: t, government_id_type: t, government_id: t, address: t, disability_status: t, disability_type: t, learning_condition: t, ...std }),
  person_relationship: new Table({ client_id: t, person_id: t, related_person_id: t, relationship_type: t, is_primary_caregiver: i, verification_status: t, start_date: t, end_date: t, ...std }, { indexes: { person: ['person_id'] } }),
  enrollment: new Table({ client_id: t, person_id: t, program_id: t, cohort_id: t, role: t, stage: t, application_responses: t, time_period_id: t, grade: t, enrolled_on: t, exited_on: t, exit_reason: t, status: t, hours_completed: r, certified_on: t, fee_tier: t, renewal_on: t, consent_given: i, consent_on: t, consent_by: t, consent_purpose: t, consent_expires_on: t, ...std }, { indexes: { year: ['client_id', 'time_period_id'], person: ['person_id'] } }),
  enrollment_status_change: new Table({ client_id: t, enrollment_id: t, field: t, from_value: t, to_value: t, changed_on: t, reason: t, ...std }, { indexes: { enrollment: ['enrollment_id'] } }),
  // Sessions & attendance, Assessments (Dec 2026), and who can open which module
  role_module_access: new Table({ client_id: t, role_id: t, module: t, access: t, can_see_personal_data: i, ...std }),
  subject: new Table({ client_id: t, name: t, code: t, ...std }),
  session: new Table({ client_id: t, program_id: t, cohort_id: t, site_id: t, facilitator_id: t, parent_session_id: t, session_type: t, topic: t, subject_id: t, planned_on: t, held_on: t, status: t, cancel_reason: t, rescheduled_to_id: t, duration_minutes: i, mode: t, headcount: i, ...std }, { indexes: { cohort: ['cohort_id'] } }),
  attendance: new Table({ client_id: t, session_id: t, attended_on: t, cohort_id: t, site_id: t, person_id: t, status: t, engagement_rating: i, reason: t, ...std }, { indexes: { session: ['session_id'], person: ['person_id'] } }),
  assessment_tool: new Table({ client_id: t, name: t, tool_type: t, version: t, external_form_id: t, valid_from: t, status: t, ...std }),
  assessment_question: new Table({ client_id: t, assessment_tool_id: t, item_code: t, text_en: t, text_hi: t, text_ta: t, text_as: t, domain: t, competency: t, level: t, weight: r, max_score: r, indicator_id: t, ...std }, { indexes: { tool: ['assessment_tool_id'] } }),
  assessment_round: new Table({ client_id: t, assessment_tool_id: t, round_type: t, time_period_id: t, label: t, program_id: t, cohort_id: t, window_start: t, window_end: t, status: t, ...std }),
  assessment: new Table({ client_id: t, assessment_round_id: t, person_id: t, site_id: t, program_id: t, subject_id: t, baseline_assessment_id: t, is_external: i, assessed_on: t, assessor_id: t, score: r, max_score: r, level: t, completion_status: t, ...std }, { indexes: { round: ['assessment_round_id'], person: ['person_id'] } }),
  assessment_response: new Table({ client_id: t, assessment_id: t, question_id: t, item_code: t, response: t, score: r, max_score: r, ...std }, { indexes: { assessment: ['assessment_id'] } }),
  // Cases & follow-ups, Indicators & targets (Dec 2026)
  case: new Table({ client_id: t, person_id: t, cohort_id: t, site_id: t, case_type: t, stage: t, opened_on: t, risk_level: t, severity: t, triggered_by_indicator_id: t, owner_id: t, owner_user_id: t, status: t, closed_on: t, resolution_type: t, closure_reason: t, themes: t, ...std }, { indexes: { person: ['person_id'] } }),
  follow_up: new Table({ client_id: t, person_id: t, household_id: t, organisation_id: t, case_id: t, placement_id: t, session_id: t, follow_up_type: t, due_on: t, done_on: t, contact_status: t, adopted: i, non_adoption_reason: t, income_amount: r, income_period: t, production_quantity: r, production_unit: t, sales_value: r, credit_received_amount: r, employer_organisation_id: t, job_role: t, monthly_pay: r, spell_start: t, spell_end: t, outcome: t, ...std }, { indexes: { case_: ['case_id'] } }),
  outcome: new Table({ client_id: t, code: t, name: t, description: t, program_id: t, sort_order: i, ...std }),
  indicator: new Table({ client_id: t, code: t, name: t, definition: t, unit: t, direction: t, frequency: t, disaggregations: t, data_source: t, outcome_id: t, program_id: t, assessment_tool_id: t, version: i, status: t, ...std }),
  indicator_value: new Table({ client_id: t, indicator_id: t, time_period_id: t, measured_on: t, collected_on: t, program_id: t, site_id: t, cohort_id: t, geographic_unit_id: t, value: r, source: t, status: t, note: t, ...std }, { indexes: { period: ['time_period_id'] } }),
  target: new Table({ client_id: t, indicator_id: t, program_id: t, geographic_unit_id: t, site_id: t, time_period_id: t, applies_to_all: i, period_start: t, period_end: t, target_type: t, target_value: r, ...std }),
  // Visits & meetings, Feedback, Content & resources (Dec 2026)
  interaction: new Table({ client_id: t, interaction_type: t, occurred_on: t, person_id: t, site_id: t, staff_id: t, program_id: t, topics: t, notes: t, actions: t, headcount: i, ...std }, { indexes: { person: ['person_id'], site: ['site_id'] } }),
  feedback: new Table({ client_id: t, feedback_type: t, person_id: t, site_id: t, submitted_at: t, rating: r, details: t, priority: t, status: t, resolved_on: t, ...std }),
  content_item: new Table({ client_id: t, title: t, content_type: t, program_id: t, subject_id: t, language: t, version: t, released_on: t, url: t, ...std }),
  content_delivery: new Table({ client_id: t, content_item_id: t, person_id: t, cohort_id: t, site_id: t, channel: t, shared_on: t, received_on: t, used_on: t, ...std }, { indexes: { item: ['content_item_id'] } }),
  // Staff & assignments, Jobs & placements (Dec 2026)
  assignment: new Table({ client_id: t, person_id: t, assignment_role: t, program_id: t, cohort_id: t, site_id: t, subject_id: t, time_period_id: t, start_date: t, end_date: t, ...std }, { indexes: { person: ['person_id'] } }),
  job_opening: new Table({ client_id: t, employer_organisation_id: t, title: t, job_role: t, program_id: t, geographic_unit_id: t, employment_type: t, openings_count: i, monthly_pay_min: r, monthly_pay_max: r, requirements: t, opened_on: t, closes_on: t, status: t, ...std }),
  placement: new Table({ client_id: t, person_id: t, job_opening_id: t, employer_organisation_id: t, enrollment_id: t, stage: t, applied_on: t, offered_on: t, joined_on: t, left_on: t, exit_reason: t, job_role: t, monthly_pay: r, ...std }, { indexes: { job: ['job_opening_id'] } }),
  // Stock & distribution, Grants & spending (Dec 2026)
  organisation: new Table({ client_id: t, name: t, org_type: t, roles: t, owner_person_id: t, sector: t, geographic_unit_id: t, status: t, ...std }),
  inventory_item: new Table({ client_id: t, name: t, item_type: t, category: t, organisation_id: t, unit: t, unit_price: r, ...std }),
  stock_movement: new Table({ client_id: t, inventory_item_id: t, site_id: t, recipient_person_id: t, recipient_site_id: t, movement_type: t, quantity: i, moved_on: t, ...std }, { indexes: { item: ['inventory_item_id'] } }),
  grant_award: new Table({ client_id: t, funder_id: t, grantee_id: t, program_id: t, name: t, start_date: t, end_date: t, approved_amount: r, currency: t, ...std }),
  grant_budget_line: new Table({ client_id: t, grant_id: t, budget_head: t, program_id: t, amount: r, ...std }),
  finance_transaction: new Table({ client_id: t, transaction_type: t, document_type: t, grant_id: t, budget_line_id: t, organisation_id: t, person_id: t, inventory_item_id: t, quantity: r, instalment_no: i, amount: r, currency: t, transacted_on: t, status: t, financial_year: t, ...std }, { indexes: { grant: ['grant_id'] } }),
})

export const db = OFFLINE ? new PowerSyncDatabase({
  schema: AppSchema,
  database: { dbFilename: 'ids.db', vfs: 'auto', enableMultiTabs: typeof SharedWorker !== 'undefined' },
}) : null
// Console access for troubleshooting on a device (as in PowerSync's own demos); it holds only what this user can already see.
if (db) (window as any)._powersync = db

/** Columns that are booleans in Postgres but 0/1 in SQLite. */
export const BOOLEANS = new Set(['consent_given', 'is_primary_caregiver', 'is_active', 'can_see_personal_data', 'is_external', 'adopted', 'applies_to_all'])
/** Columns that are JSON in Postgres but text in SQLite. */
export const JSONS = new Set(['attributes', 'labels', 'setting_value', 'application_responses', 'roles'])
const toPostgres = (data: Record<string, unknown> = {}) => Object.fromEntries(Object.entries(data).map(([k, v]) =>
  [k, BOOLEANS.has(k) && (v === 0 || v === 1) ? v === 1 : JSONS.has(k) && typeof v === 'string' ? safeJson(v) : v]))
export const safeJson = (s: string) => { try { return JSON.parse(s) } catch { return s } }

/** Postgres errors that retrying can't fix (bad data, a broken rule, no permission). */
const FATAL = [/^22...$/, /^23...$/, /^42501$/]

let cachedToken: string | null = null
export const authenticator: Authenticator = {
  async resolveCredentials() {
    if (cachedToken) return cachedToken
    const { data, error } = await supabase.auth.getSession()
    if (!data.session || error) throw new Error('Not signed in')
    cachedToken = data.session.access_token
    return cachedToken
  },
  invalidateCredentials() { cachedToken = null },
}
supabase.auth.onAuthStateChange(() => { cachedToken = null })

export type UploadProblem = { table: string; id: string; message: string }
const problems: ((p: UploadProblem) => void)[] = []
export const onUploadProblem = (f: (p: UploadProblem) => void) => { problems.push(f); return () => { problems.splice(problems.indexOf(f), 1) } }

/** Sends queued local changes to Supabase, one transaction at a time, in the order they were made. */
export const upload: MutationUploader = async ({ database }) => {
  const tx = await database.getNextCrudTransaction()
  if (!tx) return
  let last: CrudEntry | null = null
  try {
    for (const op of tx.crud) {
      last = op
      const table = supabase.schema('ids').from(op.table)
      const keyCol = op.table === 'person_pii' ? 'person_id' : 'id'
      const data = toPostgres(op.opData as Record<string, unknown>)
      delete (data as Record<string, unknown>).id
      let res: { error: { code?: string; message: string } | null }
      if (op.op === UpdateType.PUT) res = await table.upsert({ ...data, [keyCol]: op.id }, { onConflict: keyCol })
      else if (op.op === UpdateType.PATCH) res = await table.update(data).eq(keyCol, op.id)
      else res = { error: { code: '42501', message: 'Deleting records from the app is not allowed' } }
      if (res.error) throw res.error
    }
    await tx.complete()
  } catch (e: any) {
    if (typeof e?.code === 'string' && FATAL.some(rx => rx.test(e.code))) {
      // Retrying won't help: keep the queue moving, and report what was dropped so it can be fixed and re-entered.
      const p = { table: last?.table ?? '', id: last?.id ?? '', message: e.message ?? String(e) }
      console.error('Upload refused by the server, change dropped:', p)
      problems.forEach(f => f(p))
      await tx.complete()
    } else throw e // network or server hiccup: PowerSync retries later
  }
}

export async function connectSync() {
  if (!db || !POWERSYNC_URL) return
  // Already syncing: keep the connection (and its progress) rather than restarting the download.
  if (db.connected || db.currentStatus.connecting) return
  await db.init()
  await db.connect({ powerSyncEndpoint: POWERSYNC_URL, authenticator, upload })
}

/** On sign-out the local copy is wiped, so the next person on a shared phone sees nothing of it. */
export async function clearSync() {
  everSynced = false
  try { localStorage.removeItem(SYNCED_KEY) } catch { /* private mode */ }
  if (!db) return
  await db.disconnectAndClear()
}

/**
 * True once this device holds a complete copy. PowerSync's own flag can drop back to false for a moment while it
 * reconnects (say, after the laptop wakes); screens should not go back to "Downloading" for that.
 */
// Remembered across reloads too, so opening the app on a synced device doesn't flash "Downloading" while it starts up.
const SYNCED_KEY = 'ids.synced'
let everSynced = (() => { try { return localStorage.getItem(SYNCED_KEY) === '1' } catch { return false } })()
export function useHasSynced() {
  const s = useStatus()
  if (s.hasSynced && !everSynced) { everSynced = true; try { localStorage.setItem(SYNCED_KEY, '1') } catch { /* private mode */ } }
  return everSynced || !!s.hasSynced || !navigator.onLine
}
