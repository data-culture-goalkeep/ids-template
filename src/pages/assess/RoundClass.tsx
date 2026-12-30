import { useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useSession } from '../../lib/session'
import { fmtDate, useAllowedValues, useEnrollments, useSetup } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { roundOpen, type Assessment, type Round } from '../../lib/assessments'
import { Badge, Checkbox, Field, Notice, Progress } from '../../components/ui'
import { Lookup } from '../../components/Lookup'
import { usePaged } from '../../components/ListTools'

/** One round, one class at a time: who has been assessed, their score and level, and who is left. */
export function RoundClass() {
  const { roundId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const t = useT()
  const setup = useSetup(client_id)
  const year = setup.data?.currentYear
  const av = useAllowedValues(['round_status', 'assessment_level', 'completion_status'], lang)
  const rounds = useRows<Round>('assessment_round', { client_id }, { enabled: !!client_id })
  const asm = useRows<Assessment>('assessment', { client_id }, { enabled: !!client_id })
  const enr = useEnrollments(client_id, year?.id)
  const { access } = useModuleAccess()
  const [todoOnly, setTodoOnly] = useState(false)

  const round = rounds.data?.find(r => r.id === roundId)
  const classes = useMemo(() => (setup.data?.cohorts ?? []).filter(c => c.time_period_id === round?.time_period_id && (!round?.cohort_id || c.id === round.cohort_id)), [setup.data, round])
  const cls = params.get('class') || classes[0]?.id || ''
  // The baseline to compare against: the same tool's baseline round in the same year.
  const baseline = rounds.data?.find(r => round && r.id !== round.id && r.round_type === 'baseline' && r.assessment_tool_id === round.assessment_tool_id && r.time_period_id === round.time_period_id)
  const byPerson = useMemo(() => {
    const here = new Map<string, Assessment>(), base = new Map<string, Assessment>()
    for (const a of asm.data ?? []) {
      if (a.assessment_round_id === roundId) here.set(a.person_id, a)
      else if (a.assessment_round_id === baseline?.id) base.set(a.person_id, a)
    }
    return { here, base }
  }, [asm.data, roundId, baseline])
  const students = useMemo(() => (enr.data ?? []).filter(e => e.cohort_id === cls && e.status === 'active')
    .map(e => ({ id: e.person.id, name: e.person.person_pii?.full_name ?? t('common.unnamed'), ext: e.person.external_id, a: byPerson.here.get(e.person.id), b: byPerson.base.get(e.person.id) }))
    .sort((a, b) => a.name.localeCompare(b.name)), [enr.data, cls, byPerson, t])
  const shown = todoOnly ? students.filter(s => s.a?.completion_status !== 'completed') : students
  const { pageRows, pager, anchor } = usePaged(shown, 'assessment-class', [cls, todoOnly])

  if (setup.isLoading || rounds.isLoading || asm.isLoading || enr.isLoading || av.isLoading) return <p>{t('common.loading')}</p>
  if (access('education') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  if (!round) return <Notice kind="error">{t('asm.roundNotFound')}</Notice>

  const completed = students.filter(s => s.a?.completion_status === 'completed')
  const partial = students.filter(s => s.a && s.a.completion_status !== 'completed').length
  const avg = completed.length ? completed.reduce((s, x) => s + (x.a!.score ?? 0), 0) / completed.length : null
  const max = completed[0]?.a?.max_score ?? null
  const levels = ['beginner', 'developing', 'proficient'].map(l => ({ l, n: completed.filter(s => s.a!.level === l).length }))
  const canEnter = roundOpen(round) && access('education') === 'editable'
  const saved = params.get('saved')

  return (
    <div className="space-y-4">
      <p><Link to="/assessments" className="text-forest underline-offset-2 hover:underline">{t('asm.back')}</Link></p>
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold">{round.label}</h1>
          <p className="text-ink-soft">{fmtDate(round.window_start)} – {fmtDate(round.window_end)}</p>
        </div>
        <Badge value={round.status} label={av.label('round_status', round.status)} />
      </div>
      {saved && <Notice kind="success">{t('asm.saved', { name: saved })}</Notice>}
      {!roundOpen(round) && <Notice>{t('asm.notOpen')}</Notice>}

      <div className="grid gap-4 rounded-lg border border-line bg-white p-4 sm:grid-cols-2">
        <Field label={t('f.class')}>
          <Lookup label={t('f.class')} value={cls} options={classes.map(c => ({ value: c.id, label: c.name }))} onChange={v => setParams({ class: v }, { replace: true })} />
        </Field>
        <div className="space-y-2 self-end">
          <Progress done={completed.length} total={students.length} label={t('asm.assessed')} />
          <p className="text-[14px] text-ink-soft">
            {avg != null && <>{t('asm.average', { score: avg.toFixed(1), max: max ?? '' })} · </>}
            {levels.map(x => `${x.n} ${av.label('assessment_level', x.l)}`).join(' · ')}
            {partial > 0 && <> · <span className="font-medium text-[#7a5200]">{t('asm.partialCount', { n: partial })}</span></>}
          </p>
        </div>
      </div>

      <Checkbox checked={todoOnly} onChange={e => setTodoOnly(e.target.checked)} label={t('asm.todoOnly')} />

      {anchor}
      {shown.length === 0 ? <Notice>{todoOnly ? t('asm.allDone') : t('ses.emptyClass')}</Notice> : (
        <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-white">
          {pageRows.map(s => {
            const a = s.a
            return (
              <li key={s.id}>
                <Link to={`/assessments/${round.id}/${s.id}?class=${cls}`} className="flex min-h-14 items-center gap-3 px-4 py-2 hover:bg-paper"
                  aria-label={canEnter ? t('asm.enterFor', { name: s.name }) : t('asm.viewFor', { name: s.name })}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{s.name}</p>
                    <p className="text-[13px] text-ink-soft">{s.ext ?? t('person.noId')}{s.b?.score != null && <> · {t('asm.baselineScore', { score: s.b.score, max: s.b.max_score ?? '' })}</>}</p>
                  </div>
                  {a ? (
                    <div className="flex flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                      <span className="tabular-nums font-semibold">{a.score ?? 0} / {a.max_score ?? '—'}</span>
                      {a.completion_status === 'completed' && a.level
                        ? <Badge value={a.level} label={av.label('assessment_level', a.level)} />
                        : <Badge value="in_progress" label={t('asm.partial')} />}
                    </div>
                  ) : <span className="text-[14px] text-ink-soft">{t('asm.notYet')}</span>}
                  <ChevronRight aria-hidden className="size-5 shrink-0 text-ink-soft" />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      {pager}
    </div>
  )
}
