import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { TriangleAlert } from 'lucide-react'
import { useSession } from '../../lib/session'
import { fmtDate } from '../../lib/data'
import { useT } from '../../lib/i18n'
import { useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { elapsed, inr, totals, type BudgetLine, type Grant, type Org, type Txn } from '../../lib/grants'
import { ButtonLink, LastUpdated, Notice, latest } from '../../components/ui'

/** Each grant: what was approved, received and spent, how fast it is being spent, and each budget line against its budget. */
export function GrantsOverview() {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const t = useT()
  const grants = useRows<Grant>('grant_award', { client_id }, { enabled: !!client_id, order: 'start_date', desc: true })
  const lines = useRows<BudgetLine>('grant_budget_line', { client_id }, { enabled: !!client_id })
  const txns = useRows<Txn>('finance_transaction', { client_id }, { enabled: !!client_id })
  const orgs = useRows<Org>('organisation', { client_id }, { enabled: !!client_id })
  const { access } = useModuleAccess()
  const sum = useMemo(() => totals(txns.data ?? []), [txns.data])

  if (grants.isLoading || lines.isLoading || txns.isLoading) return <p>{t('common.loading')}</p>
  if (access('finance') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  const pending = (txns.data ?? []).filter(x => x.status === 'submitted').length

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto"><h1 className="text-2xl font-bold">{t('grt.title')}</h1><p className="text-ink-soft">{t('grt.sub')}</p><LastUpdated at={latest(txns.data)} /></div>
        {access('finance') === 'editable' && <ButtonLink to="/grants/new">{t('nav.recordTxn')}</ButtonLink>}
      </div>
      {pending > 0 && <Notice>{t('grt.pending', { n: pending })} <Link className="underline" to="/grants/transactions?status=submitted">{t('grt.review')}</Link></Notice>}
      {(grants.data ?? []).length === 0 && <Notice>{t('grt.none')}</Notice>}
      {(grants.data ?? []).map(g => {
        const approved = g.approved_amount ?? 0, received = sum.received(g.id), spent = sum.spent(g.id)
        const time = elapsed(g), spentShare = approved ? spent / approved : 0
        const gl = (lines.data ?? []).filter(l => l.grant_id === g.id).sort((a, b) => a.budget_head.localeCompare(b.budget_head))
        const fast = time != null && spentShare > time + 0.1
        return (
          <section key={g.id} className="overflow-hidden rounded-lg border border-line bg-white" aria-labelledby={`g-${g.id}`}>
            <div className="border-b border-line p-4">
              <h2 id={`g-${g.id}`} className="text-lg font-semibold">{g.name}</h2>
              <p className="text-[14px] text-ink-soft">{orgs.data?.find(o => o.id === g.funder_id)?.name ?? '—'} · {fmtDate(g.start_date)} – {fmtDate(g.end_date)}</p>
              <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[[t('grt.approved'), approved], [t('grt.received'), received], [t('grt.spent'), spent], [t('grt.inHand'), received - spent]].map(([k, v]) => (
                  <div key={k as string}><dt className="text-[13px] text-ink-soft">{k}</dt><dd className={`text-lg font-semibold tabular-nums ${(v as number) < 0 ? 'text-alert' : ''}`}>{inr(v as number)}</dd></div>
                ))}
              </dl>
              {time != null && (
                <p className={`mt-2 text-[14px] ${fast ? 'font-medium text-[#7a5200]' : 'text-ink-soft'}`}>
                  {fast && <TriangleAlert aria-hidden className="mr-1 inline size-4" />}{t('grt.pace', { spent: Math.round(spentShare * 100), time: Math.round(time * 100) })}
                </p>
              )}
            </div>
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[36rem] text-left text-[15px]">
                <thead className="text-[13px] text-ink-soft">
                  <tr><th scope="col" className="px-4 py-2 font-medium">{t('grt.line')}</th><th scope="col" className="px-3 py-2 text-right font-medium">{t('grt.budget')}</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">{t('grt.spent')}</th><th scope="col" className="px-3 py-2 text-right font-medium">{t('grt.left')}</th>
                    <th scope="col" className="w-40 px-4 py-2 font-medium"><span className="sr-only">{t('grt.used')}</span></th></tr>
                </thead>
                <tbody>
                  {gl.map(l => {
                    const b = l.amount ?? 0, s = sum.lineSpent(l.id), over = s > b, pct = b ? Math.min(100, Math.round((s / b) * 100)) : 0
                    return (
                      <tr key={l.id} className="border-t border-line">
                        <th scope="row" className="px-4 py-2 font-normal">{l.budget_head}</th>
                        <td className="px-3 py-2 text-right tabular-nums">{inr(b)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{inr(s)}</td>
                        <td className={`px-3 py-2 text-right tabular-nums ${over ? 'font-semibold text-alert' : ''}`}>{over && <TriangleAlert aria-label={t('grt.over')} className="mr-1 inline size-4" />}{inr(b - s)}</td>
                        <td className="px-4 py-2"><div className="h-2 overflow-hidden rounded-full bg-[#e6ebe8]" aria-hidden><div className={`h-full rounded-full ${over ? 'bg-alert' : 'bg-forest'}`} style={{ width: `${pct}%` }} /></div>
                          <span className="sr-only">{t('grt.usedPct', { n: b ? Math.round((s / b) * 100) : 0 })}</span></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )
      })}
      <p className="text-[13px] text-ink-soft">{t('grt.howCounted')}</p>
    </div>
  )
}
