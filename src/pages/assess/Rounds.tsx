import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useSession } from '../../lib/session'
import { fmtDate, useAllowedValues, useEnrollments, useSetup } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import type { Assessment, Round, Tool } from '../../lib/assessments'
import { Badge, Notice, Progress } from '../../components/ui'

/** This year's assessment rounds, each with how far data collection has got. */
export function Rounds() {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const t = useT()
  const setup = useSetup(client_id)
  const year = setup.data?.currentYear
  const av = useAllowedValues(['round_type', 'round_status'], lang)
  const rounds = useRows<Round>('assessment_round', { client_id, time_period_id: year?.id }, { enabled: !!year, order: 'window_start' })
  const tools = useRows<Tool>('assessment_tool', { client_id }, { enabled: !!client_id })
  const asm = useRows<Assessment>('assessment', { client_id }, { enabled: !!client_id })
  const enr = useEnrollments(client_id, year?.id)
  const { access } = useModuleAccess()

  const active = useMemo(() => (enr.data ?? []).filter(e => e.status === 'active'), [enr.data])
  const [done, partial] = useMemo(() => {
    const d = new Map<string, Set<string>>(), p = new Map<string, number>()
    for (const a of asm.data ?? []) {
      if (a.completion_status === 'completed') (d.get(a.assessment_round_id) ?? d.set(a.assessment_round_id, new Set()).get(a.assessment_round_id)!).add(a.person_id)
      else p.set(a.assessment_round_id, (p.get(a.assessment_round_id) ?? 0) + 1)
    }
    return [d, p]
  }, [asm.data])

  if (setup.isLoading || rounds.isLoading || av.isLoading || asm.isLoading || enr.isLoading) return <p>{t('common.loading')}</p>
  if (access('education') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  if (rounds.error) return <Notice kind="error">{t('asm.loadError', { msg: rounds.error.message })}</Notice>

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">{t('asm.title')}</h1>
        <p className="text-ink-soft">{t('asm.sub', { year: year?.name ?? '' })}</p>
      </div>
      {(rounds.data ?? []).length === 0 && <Notice>{t('asm.noRounds')}</Notice>}
      <ul className="grid gap-3 md:grid-cols-2">
        {(rounds.data ?? []).map(r => {
          const pool = active.filter(e => !r.cohort_id || e.cohort_id === r.cohort_id)
          const n = pool.filter(e => done.get(r.id)?.has(e.person.id)).length
          return (
            <li key={r.id}>
              <Link to={`/assessments/${r.id}`} className="block h-full rounded-lg border border-line bg-white p-4 hover:border-forest">
                <div className="mb-1 flex items-start justify-between gap-2">
                  <h2 className="text-lg font-semibold">{r.label}</h2>
                  <Badge value={r.status} label={av.label('round_status', r.status)} />
                </div>
                <p className="mb-3 text-[14px] text-ink-soft">
                  {tools.data?.find(x => x.id === r.assessment_tool_id)?.name} · {av.label('round_type', r.round_type)} · {fmtDate(r.window_start)} – {fmtDate(r.window_end)}
                </p>
                <Progress done={n} total={pool.length} label={t('asm.assessed')} />
                {(partial.get(r.id) ?? 0) > 0 && <p className="mt-2"><Badge value="in_progress" label={t('asm.partialCount', { n: partial.get(r.id)! })} /></p>}
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
