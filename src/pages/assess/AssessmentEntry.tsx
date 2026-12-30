import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useSession } from '../../lib/session'
import { fmtDate, useAllowedValues, useEnrollments, useSetup, type Cohort } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { useUnsavedForm } from '../../lib/unsaved'
import { todayIso, useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { dateProblem, levelFor, questionText, roundOpen, saveAssessment, sortQuestions, type Assessment, type Question, type Response, type Round, type Tool } from '../../lib/assessments'
import { Badge, Button, Field, Input, Notice, Segmented } from '../../components/ui'
import { AuditInfo } from '../../components/AuditInfo'

export function AssessmentEntry() {
  const { roundId = '', personId = '' } = useParams()
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const t = useT()
  const { lang } = useLang()
  const setup = useSetup(client_id)
  const av = useAllowedValues(['assessment_level', 'completion_status'], lang)
  const rounds = useRows<Round>('assessment_round', { client_id }, { enabled: !!client_id })
  const round = rounds.data?.find(r => r.id === roundId)
  const tools = useRows<Tool>('assessment_tool', { client_id }, { enabled: !!client_id })
  const qs = useRows<Question>('assessment_question', { assessment_tool_id: round?.assessment_tool_id }, { enabled: !!round })
  const mine = useRows<Assessment>('assessment', { person_id: personId })
  const here = mine.data?.find(a => a.assessment_round_id === roundId) ?? null
  const resp = useRows<Response>('assessment_response', { assessment_id: here?.id ?? '' }, { enabled: !!here })
  const { access, isLoading: accessLoading } = useModuleAccess()

  if (setup.isLoading || rounds.isLoading || tools.isLoading || qs.isLoading || mine.isLoading || resp.isLoading || av.isLoading || accessLoading) return <p>{t('common.loading')}</p>
  if (access('education') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  if (!round) return <Notice kind="error">{t('asm.roundNotFound')}</Notice>
  return <Entry key={here?.id ?? 'new'} round={round} tool={tools.data?.find(x => x.id === round.assessment_tool_id)} questions={sortQuestions(qs.data ?? [])}
    existing={here} responses={resp.data ?? []} history={mine.data ?? []} rounds={rounds.data ?? []} av={av}
    cohorts={setup.data?.cohorts ?? []} canEdit={roundOpen(round) && access('education') === 'editable'} />
}

function Entry({ round, tool, questions, existing, responses, history, rounds, av, cohorts, canEdit }: {
  round: Round; tool: Tool | undefined; questions: Question[]; existing: Assessment | null; responses: Response[]; history: Assessment[]; rounds: Round[]
  av: ReturnType<typeof useAllowedValues>; cohorts: Cohort[]; canEdit: boolean
}) {
  const { personId = '' } = useParams()
  const [params] = useSearchParams()
  const { appUser } = useSession()
  const client_id = appUser!.client_id
  const t = useT()
  const { lang } = useLang()
  const nav = useNavigate()
  const enr = useEnrollments(client_id, round.time_period_id)
  const me = enr.data?.find(e => e.person.id === personId)
  const cls = params.get('class') ?? me?.cohort_id ?? ''
  const cohort = cohorts.find(c => c.id === (me?.cohort_id ?? cls))

  const [scores, setScores] = useState<Record<string, number>>(() => Object.fromEntries(responses.filter(r => r.score != null).map(r => [r.question_id, r.score!])))
  const [date, setDate] = useState(existing?.assessed_on ?? todayIso())
  const [dateErr, setDateErr] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { bind, guard, saved } = useUnsavedForm()

  const domains = useMemo(() => {
    const m = new Map<string, Question[]>()
    for (const q of questions) (m.get(q.domain ?? '') ?? m.set(q.domain ?? '', []).get(q.domain ?? '')!).push(q)
    return [...m.entries()]
  }, [questions])
  const max = questions.reduce((s, q) => s + (q.max_score ?? 0), 0)
  const total = questions.reduce((s, q) => s + (scores[q.id] ?? 0), 0)
  const left = questions.filter(q => scores[q.id] == null).length
  const level = left === 0 ? levelFor(total, max, tool) : null
  // Baseline for comparison: this person's result in the same tool's baseline round that year.
  const baseRound = rounds.find(r => r.id !== round.id && r.round_type === 'baseline' && r.assessment_tool_id === round.assessment_tool_id && r.time_period_id === round.time_period_id)
  const base = history.find(a => a.assessment_round_id === baseRound?.id && a.completion_status === 'completed')

  // Next person in the class still to assess (in name order, wrapping round), for "Save and next".
  const asmAll = useRows<Assessment>('assessment', { assessment_round_id: round.id })
  const nextTodo = useMemo(() => {
    const done = new Set((asmAll.data ?? []).filter(a => a.completion_status === 'completed').map(a => a.person_id))
    const list = (enr.data ?? []).filter(e => e.cohort_id === cls && e.status === 'active')
      .sort((a, b) => (a.person.person_pii?.full_name ?? '').localeCompare(b.person.person_pii?.full_name ?? ''))
    const i = list.findIndex(e => e.person.id === personId)
    return [...list.slice(i + 1), ...list.slice(0, Math.max(i, 0))].find(e => !done.has(e.person.id) && e.person.id !== personId)?.person.id ?? null
  }, [asmAll.data, enr.data, cls, personId])

  const name = me?.person.person_pii?.full_name ?? t('common.unnamed')
  async function save(goNext: boolean) {
    setSaveError(null)
    const d = dateProblem(date, round, todayIso())
    setDateErr(d)
    if (d) { document.getElementById('assessed-on')?.focus(); return }
    if (left === questions.length) { setSaveError(t('v.noScores')); return }
    setBusy(true)
    try {
      await saveAssessment(scores, questions, date, { assessment: existing, responses },
        { clientId: client_id, round, tool, personId, siteId: cohort?.site_id ?? me?.person.site_id ?? null, baselineId: round.round_type === 'baseline' ? null : base?.id ?? null })
      saved()
      if (goNext && nextTodo) nav(`/assessments/${round.id}/${nextTodo}?class=${cls}&prev=${encodeURIComponent(name)}`)
      else nav(`/assessments/${round.id}?class=${cls}&saved=${encodeURIComponent(name)}`)
    } catch (x: any) { setSaveError(x.message ?? String(x)) } finally { setBusy(false) }
  }

  const prev = params.get('prev')
  return (
    <div {...bind} className="mx-auto max-w-3xl space-y-4 pb-2">
      {guard}
      <p><Link to={`/assessments/${round.id}?class=${cls}`} className="text-forest underline-offset-2 hover:underline">{t('asm.backTo', { round: round.label })}</Link></p>
      {prev && <Notice kind="success">{t('asm.saved', { name: prev })}</Notice>}
      <div>
        <h1 className="text-2xl font-bold">{name}</h1>
        <p className="text-ink-soft">{me?.person.external_id ?? t('person.noId')} · {cohort?.name ?? ''} · {round.label}</p>
      </div>
      {!canEdit && <Notice>{roundOpen(round) ? t('mod.readOnly') : t('asm.notOpen')}</Notice>}
      {base && round.round_type !== 'baseline' && (
        <p className="text-[15px]">{t('asm.baselineWas', { score: base.score ?? 0, max: base.max_score ?? '', date: fmtDate(base.assessed_on) })}{' '}
          {base.level && <Badge value={base.level} label={av.label('assessment_level', base.level)} />}</p>
      )}

      <fieldset disabled={!canEdit || busy} className="space-y-4">
        <div className="rounded-lg border border-line bg-white p-4 sm:max-w-xs">
          <Field label={t('f.assessedOn')} required error={dateErr ? t(dateErr, { from: fmtDate(round.window_start), to: fmtDate(round.window_end) }) : undefined}>
            <Input id="assessed-on" type="date" aria-invalid={!!dateErr} value={date} min={round.window_start ?? undefined} max={todayIso()} onChange={e => setDate(e.target.value)} />
          </Field>
        </div>
        {domains.map(([domain, list]) => {
          const sub = list.reduce((s, q) => s + (scores[q.id] ?? 0), 0), subMax = list.reduce((s, q) => s + (q.max_score ?? 0), 0)
          return (
            <section key={domain} className="rounded-lg border border-line bg-white p-4 sm:p-5" aria-labelledby={`d-${domain}`}>
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h2 id={`d-${domain}`} className="text-base font-semibold">{t(`domain.${domain}`)}</h2>
                <span className="tabular-nums text-[15px] text-ink-soft">{sub} / {subMax}</span>
              </div>
              <ol className="space-y-4">
                {list.map(q => {
                  const opts = Array.from({ length: (q.max_score ?? 0) + 1 }, (_, i) => ({ value: String(i), label: String(i) }))
                  return (
                    <li key={q.id}>
                      <p className="mb-2 text-[15px]"><span className="mr-2 tabular-nums text-ink-soft">{q.item_code}</span>{questionText(q, lang)}</p>
                      <Segmented name={`q-${q.id}`} label={`${q.item_code} ${questionText(q, lang)}`} options={opts}
                        value={scores[q.id] != null ? String(scores[q.id]) : null} onChange={v => setScores(s => ({ ...s, [q.id]: +v }))} />
                    </li>
                  )
                })}
              </ol>
            </section>
          )
        })}
      </fieldset>

      {saveError && <Notice kind="error">{t('asm.saveError', { msg: saveError })}</Notice>}
      <div className="sticky bottom-0 -mx-4 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur">
        <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1" aria-live="polite">
          <span className="text-lg font-bold tabular-nums">{t('asm.total', { score: total, max })}</span>
          {level && <Badge value={level} label={av.label('assessment_level', level)} />}
          {base?.score != null && round.round_type !== 'baseline' && left === 0 && (
            <span className="text-[14px] text-ink-soft">{t('asm.change', { n: (total - base.score >= 0 ? '+' : '') + (total - base.score) })}</span>
          )}
          {left > 0 && <span className="text-[14px] text-ink-soft">{t('asm.left', { n: left, total: questions.length })}</span>}
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-3">
            {/* With questions left unscored, the buttons say so: the entry is saved as partial. */}
            <Button type="button" disabled={busy} onClick={() => save(true)}>
              {left > 0 ? (nextTodo ? t('asm.savePartialNext') : t('asm.savePartial')) : nextTodo ? t('asm.saveNext') : t('asm.save')}
            </Button>
            {nextTodo && <Button type="button" variant="quiet" disabled={busy} onClick={() => save(false)}>{left > 0 ? t('asm.savePartial') : t('asm.save')}</Button>}
          </div>
        )}
      </div>
      <AuditInfo row={existing} />
    </div>
  )
}
