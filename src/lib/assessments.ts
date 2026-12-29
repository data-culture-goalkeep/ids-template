import { saveRows, uuid, type Change } from './store'
import { OFFLINE } from './powersync'
import { track } from './analytics'
import type { Lang } from './data'

export type Round = { id: string; assessment_tool_id: string; round_type: string; time_period_id: string; label: string; program_id: string | null
  cohort_id: string | null; window_start: string | null; window_end: string | null; status: string }
export type Tool = { id: string; name: string; attributes: { levels?: { developing?: number; proficient?: number } } | null }
export type Question = { id: string; assessment_tool_id: string; item_code: string; text_en: string; text_hi: string | null; text_ta: string | null; text_as: string | null
  domain: string | null; max_score: number | null; attributes: { sort?: number } | null }
export type Assessment = { id: string; assessment_round_id: string; person_id: string; site_id: string | null; score: number | null; max_score: number | null
  level: string | null; completion_status: string | null; assessed_on: string | null; baseline_assessment_id: string | null; subject_id: string | null }
export type Response = { id: string; assessment_id: string; question_id: string; score: number | null }

export const questionText = (q: Question, lang: Lang) => (lang !== 'en' && q[`text_${lang}`]) || q.text_en
export const sortQuestions = (qs: Question[]) => [...qs].sort((a, b) => (a.attributes?.sort ?? 99) - (b.attributes?.sort ?? 99) || a.item_code.localeCompare(b.item_code))

/** Level from the share of marks scored; the cut-offs live on the tool (attributes.levels), with sensible defaults. */
export function levelFor(score: number, max: number, tool: Tool | undefined) {
  const cut = { developing: 0.4, proficient: 0.75, ...(tool?.attributes?.levels ?? {}) }
  const share = max ? score / max : 0
  return share >= cut.proficient ? 'proficient' : share >= cut.developing ? 'developing' : 'beginner'
}

/** Rounds take entries only while open, and only for dates inside their window. */
export const roundOpen = (r: Round) => r.status === 'open'
export function dateProblem(date: string, r: Round, today: string): string | null {
  if (!date) return 'v.assessedOn'
  if (date > today) return 'v.assessedFuture'
  if ((r.window_start && date < r.window_start) || (r.window_end && date > r.window_end)) return 'v.outsideWindow'
  return null
}

type Ctx = { clientId: string; round: Round; tool: Tool | undefined; personId: string; siteId: string | null; baselineId: string | null }

/**
 * Saves one person's answers for a round. Answered questions are added or updated; unanswered ones are left out.
 * The assessment is "completed" only when every question has a score, and only then gets a level.
 */
export async function saveAssessment(scores: Record<string, number>, questions: Question[], date: string, existing: { assessment: Assessment | null; responses: Response[] }, c: Ctx) {
  const id = existing.assessment?.id ?? uuid()
  const answered = questions.filter(q => scores[q.id] != null)
  const complete = answered.length === questions.length
  const score = answered.reduce((s, q) => s + scores[q.id], 0)
  const max = questions.reduce((s, q) => s + (q.max_score ?? 0), 0)
  const row = {
    id, client_id: c.clientId, assessment_round_id: c.round.id, person_id: c.personId, site_id: c.siteId, program_id: c.round.program_id,
    baseline_assessment_id: c.baselineId, assessed_on: date, score, max_score: max,
    level: complete ? levelFor(score, max, c.tool) : null, completion_status: complete ? 'completed' : 'in_progress',
  }
  const changes: Change[] = [{ table: 'assessment', op: existing.assessment ? 'update' : 'insert', row }]
  const before = new Map(existing.responses.map(r => [r.question_id, r]))
  for (const q of answered) {
    const prev = before.get(q.id), s = scores[q.id]
    if (!prev) changes.push({ table: 'assessment_response', op: 'insert', row: { id: uuid(), client_id: c.clientId, assessment_id: id, question_id: q.id, item_code: q.item_code, response: String(s), score: s, max_score: q.max_score } })
    else if (prev.score !== s) changes.push({ table: 'assessment_response', op: 'update', row: { id: prev.id, response: String(s), score: s } })
  }
  await saveRows(changes)
  track('assessment_saved', { round_type: c.round.round_type, completion_status: row.completion_status, new: !existing.assessment, online: navigator.onLine, offline_mode: OFFLINE })
}
