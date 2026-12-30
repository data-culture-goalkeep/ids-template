import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Check, TriangleAlert } from 'lucide-react'
import { useSession } from '../../lib/session'
import { useAllowedValues, useEnrollments, useSetup } from '../../lib/data'
import { LastUpdated, latest } from '../../components/ui'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { combine, fmtValue, meets, reportableMonths, targetFor, type Indicator, type Month, type Outcome, type Target, type Value } from '../../lib/indicators'
import { Badge, Field, Notice } from '../../components/ui'
import { Lookup } from '../../components/Lookup'

/** One month at a glance: every indicator, school by school, against its target, and where each school's report stands. */
export function IndicatorOverview() {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const t = useT()
  const [params, setParams] = useSearchParams()
  const setup = useSetup(client_id)
  const av = useAllowedValues(['value_status', 'indicator_unit'], lang)
  const months = useRows<Month>('time_period', { client_id, period_type: 'month' }, { enabled: !!client_id })
  const outcomes = useRows<Outcome>('outcome', { client_id }, { enabled: !!client_id, order: 'sort_order' })
  const inds = useRows<Indicator>('indicator', { client_id, status: 'active' }, { enabled: !!client_id })
  const targets = useRows<Target>('target', { client_id }, { enabled: !!client_id })
  const vals = useRows<Value>('indicator_value', { client_id }, { enabled: !!client_id })
  const enr = useEnrollments(client_id, setup.data?.currentYear?.id)
  // Children enrolled at each school this year: the weights for program-wide percentages.
  const kids = useMemo(() => { const m = new Map<string, number>(); for (const e of enr.data ?? []) if (e.status === 'active' && e.person.site_id) m.set(e.person.site_id, (m.get(e.person.site_id) ?? 0) + 1); return m }, [enr.data])
  const { access, isLoading } = useModuleAccess()

  const ms = useMemo(() => reportableMonths(months.data ?? []), [months.data])
  const withData = new Set((vals.data ?? []).map(v => v.time_period_id))
  const month = ms.find(m => m.id === params.get('month')) ?? ms.find(m => withData.has(m.id)) ?? ms[0]
  const sites = setup.data?.sites ?? []
  const here = useMemo(() => (vals.data ?? []).filter(v => v.time_period_id === month?.id), [vals.data, month])
  const cell = (i: string, s: string) => here.find(v => v.indicator_id === i && v.site_id === s)

  if (isLoading || setup.isLoading || months.isLoading || inds.isLoading || vals.isLoading || av.isLoading) return <p>{t('common.loading')}</p>
  if (access('mel_framework') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  if (!month) return <Notice>{t('ind.noMonths')}</Notice>
  const list = [...(inds.data ?? [])].sort((a, b) => (a.attributes?.sort ?? 99) - (b.attributes?.sort ?? 99))
  const groups = [...(outcomes.data ?? []).map(o => ({ o, list: list.filter(i => i.outcome_id === o.id) })), { o: null, list: list.filter(i => !i.outcome_id) }].filter(g => g.list.length)
  // Where each school's report for the month stands: the least advanced of its values.
  const ORDER = ['rejected', 'draft', 'submitted', 'verified']
  const schoolStatus = (s: string) => {
    const vs = here.filter(v => v.site_id === s)
    if (!vs.length) return null
    return vs.map(v => v.status ?? 'draft').sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))[0]
  }
  const dir = (i: Indicator) => i.direction === 'lower_is_better' ? '≤' : i.direction === 'higher_is_better' ? '≥' : ''
  const mark = (ok: boolean | null) => ok == null ? null : ok
    ? <Check aria-label={t('ind.met')} className="inline size-4 text-forest" />
    : <TriangleAlert aria-label={t('ind.notMet')} className="inline size-4 text-[#b06d00]" />

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold">{t('ind.title')}</h1>
          <p className="text-ink-soft">{t('ind.sub')}</p>
          <LastUpdated at={latest(here)} />
        </div>
        <div className="w-48"><Field label={t('f.month')}>
          <Lookup label={t('f.month')} value={month.id} options={ms.map(m => ({ value: m.id, label: m.name }))} onChange={v => setParams({ month: v }, { replace: true })} />
        </Field></div>
      </div>

      {/* Where each school's report stands, with the way in to enter or review it */}
      <ul className="grid gap-2 sm:grid-cols-3">
        {sites.map(s => {
          const st = schoolStatus(s.id)
          return (
            <li key={s.id}>
              <Link to={`/indicators/enter?month=${month.id}&school=${s.id}`} className="flex min-h-14 items-center justify-between gap-2 rounded-lg border border-line bg-white px-3 py-2 hover:border-forest">
                <span className="font-medium">{s.name}</span>
                {st ? <Badge value={st} label={av.label('value_status', st)} /> : <span className="text-[14px] text-ink-soft">{t('ind.notStarted')}</span>}
              </Link>
            </li>
          )
        })}
      </ul>

      {groups.map(({ o, list }) => (
        <section key={o?.id ?? 'none'} className="overflow-hidden rounded-lg border border-line bg-white" aria-labelledby={`o-${o?.id}`}>
          <h2 id={`o-${o?.id}`} className="border-b border-line bg-paper px-4 py-2 font-semibold">{o ? `${o.code} · ${o.name}` : t('ind.otherIndicators')}</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-[15px]">
              <thead className="text-[13px] text-ink-soft">
                <tr><th className="px-4 py-2 font-medium">{t('ind.indicator')}</th><th className="px-3 py-2 font-medium">{t('ind.target')}</th>
                  {sites.map(s => <th key={s.id} className="px-3 py-2 text-right font-medium">{s.name.replace(/^ZP School /, '')}</th>)}
                  <th className="px-4 py-2 text-right font-medium">{t('ind.allSchools')}</th></tr>
              </thead>
              <tbody>
                {list.map(i => {
                  const tgt = targetFor(targets.data ?? [], i.id, null, month.start_date)
                  const nums = sites.flatMap(s => { const v = cell(i.id, s.id)?.value; return v == null ? [] : [{ value: v, weight: kids.get(s.id) }] })
                  const all = combine(nums, i.unit)
                  const allTarget = tgt == null ? null : i.unit === 'count' || i.unit === 'inr' ? tgt * sites.length : tgt
                  return (
                    <tr key={i.id} className="border-t border-line align-top">
                      <th scope="row" className="px-4 py-2 font-normal"><span className="mr-1 text-ink-soft">{i.code}</span>{i.name}</th>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums text-ink-soft">{tgt == null ? '—' : `${dir(i)} ${fmtValue(tgt, i.unit)}`}</td>
                      {sites.map(s => {
                        const v = cell(i.id, s.id), st = targetFor(targets.data ?? [], i.id, s.id, month.start_date)
                        return (
                          <td key={s.id} className="whitespace-nowrap px-3 py-2 text-right tabular-nums" title={i.unit === 'percent' && v?.value != null ? t('ind.ofChildren', { v: fmtValue(v.value, i.unit), n: kids.get(s.id) ?? 0 }) : undefined}>
                            {fmtValue(v?.value, i.unit)} {mark(meets(v?.value, st, i.direction))}
                            {v && v.status !== 'verified' && <span className="block text-[12px] text-ink-soft">{av.label('value_status', v.status)}</span>}
                          </td>
                        )
                      })}
                      <td className="whitespace-nowrap px-4 py-2 text-right font-semibold tabular-nums">{fmtValue(all, i.unit)} {mark(meets(all, allTarget, i.direction))}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      <p className="text-[13px] text-ink-soft">{t('ind.howCombined')}</p>
    </div>
  )
}
