import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSession } from '../../lib/session'
import { fmtDate, useEnrollments, useSetup } from '../../lib/data'
import { useT } from '../../lib/i18n'
import { useUnsavedForm } from '../../lib/unsaved'
import { todayIso, useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { balances, distribute, type Item, type Movement } from '../../lib/stock'
import { Button, ButtonLink, Checkbox, Field, Input, Notice } from '../../components/ui'
import { Lookup } from '../../components/Lookup'

/**
 * Hand an item to a class. Everyone who hasn't had it this year starts ticked with one each; those who have are shown
 * with when they got it and start unticked. The total can't be more than the school holds.
 */
export function Distribute() {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const t = useT()
  const setup = useSetup(client_id)
  const year = setup.data?.currentYear
  const items = useRows<Item>('inventory_item', { client_id }, { enabled: !!client_id })
  const moves = useRows<Movement>('stock_movement', { client_id }, { enabled: !!client_id })
  const enr = useEnrollments(client_id, year?.id)
  const { access, isLoading } = useModuleAccess()
  const [item, setItem] = useState('')
  const [cls, setCls] = useState('')
  const [on, setOn] = useState(todayIso())
  const [given, setGiven] = useState<Record<string, number>>({})
  const [err, setErr] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const { bind, guard, saved } = useUnsavedForm()

  const cohort = setup.data?.cohorts.find(c => c.id === cls)
  const onHand = useMemo(() => balances(moves.data ?? []), [moves.data])
  // What each student has already been given of this item this year, for the note beside their name.
  const before = useMemo(() => {
    const m = new Map<string, Movement[]>()
    for (const x of moves.data ?? []) if (x.movement_type === 'issued' && x.inventory_item_id === item && x.recipient_person_id && (!year || (x.moved_on ?? '') >= year.start_date))
      (m.get(x.recipient_person_id) ?? m.set(x.recipient_person_id, []).get(x.recipient_person_id)!).push(x)
    return m
  }, [moves.data, item, year])
  const roster = useMemo(() => (enr.data ?? []).filter(e => e.cohort_id === cls && e.status === 'active')
    .map(e => ({ id: e.person.id, name: e.person.person_pii?.full_name ?? t('common.unnamed'), ext: e.person.external_id }))
    .sort((a, b) => a.name.localeCompare(b.name)), [enr.data, cls, t])
  useEffect(() => { setGiven(Object.fromEntries(roster.map(r => [r.id, before.has(r.id) ? 0 : 1]))) }, [roster, before])

  if (isLoading || setup.isLoading || items.isLoading || moves.isLoading) return <p>{t('common.loading')}</p>
  if (access('inventory') !== 'editable') return <Notice kind="error">{access('inventory') === 'hidden' ? t('mod.noAccess') : t('mod.readOnly')}</Notice>
  const classes = (setup.data?.cohorts ?? []).filter(c => c.time_period_id === year?.id)
  const it = items.data?.find(i => i.id === item)
  const have = cohort?.site_id && item ? onHand(cohort.site_id, item) : null
  const total = Object.values(given).reduce((a, b) => a + b, 0)
  const site = setup.data?.sites.find(s => s.id === cohort?.site_id)

  async function save() {
    setMsg(null)
    const e = !item ? 'v.item' : !cls ? 'v.class' : !on || on > todayIso() ? 'v.notFuture' : total === 0 ? 'v.nobody' : have != null && total > have ? 'v.moreThanStock' : null
    setErr(e); if (e) return
    setBusy(true)
    try {
      const n = await distribute(item, cohort!.site_id!, given, on, client_id!)
      saved()
      setMsg({ kind: 'success', text: t('stk.distributed', { n, item: it?.name ?? '' }) })
    } catch (x: any) { setMsg({ kind: 'error', text: t('adm.saveError', { msg: x.message ?? String(x) }) }) } finally { setBusy(false) }
  }

  return (
    <div {...bind} className="mx-auto max-w-3xl space-y-4">
      {guard}
      <p><Link to="/stock" className="text-forest underline-offset-2 hover:underline">{t('stk.back')}</Link></p>
      <div><h1 className="text-2xl font-bold">{t('nav.distribute')}</h1><p className="text-ink-soft">{t('stk.distSub')}</p></div>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      <fieldset disabled={busy} className="grid gap-3 rounded-lg border border-line bg-white p-4 sm:grid-cols-3">
        <Field label={t('stk.item')} required><Lookup label={t('stk.item')} value={item} options={(items.data ?? []).filter(i => !i.attributes?.retired).map(i => ({ value: i.id, label: i.name }))} onChange={v => { setItem(v); setMsg(null) }} /></Field>
        <Field label={t('f.class')} required><Lookup label={t('f.class')} value={cls} options={classes.map(c => ({ value: c.id, label: c.name }))} onChange={v => { setCls(v); setMsg(null) }} /></Field>
        <Field label={t('f.date')} required><Input type="date" max={todayIso()} value={on} onChange={e => setOn(e.target.value)} /></Field>
      </fieldset>

      {item && cls && (
        <section className="rounded-lg border border-line bg-white p-4" aria-labelledby="dist-h">
          <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <h2 id="dist-h" className="mr-auto font-semibold">{cohort?.name}</h2>
            <Button type="button" variant="quiet" onClick={() => setGiven(Object.fromEntries(roster.map(r => [r.id, 1])))}>{t('stk.everyoneOne')}</Button>
            <Button type="button" variant="quiet" onClick={() => setGiven(Object.fromEntries(roster.map(r => [r.id, 0])))}>{t('stk.nobody')}</Button>
          </div>
          <p className={`mb-3 text-[15px] tabular-nums ${have != null && total > have ? 'font-medium text-alert' : ''}`} aria-live="polite">
            {t('stk.giving', { n: total, unit: it?.unit ?? '' })} · {t('stk.atSchool', { school: site?.name ?? '', n: have ?? 0 })}
          </p>
          {roster.length === 0 ? <Notice>{t('ses.emptyClass')}</Notice> : (
            <ul className="divide-y divide-line">
              {roster.map(r => {
                const prev = before.get(r.id)
                return (
                  <li key={r.id} className="flex items-center gap-3 py-2">
                    <label className="flex min-h-11 min-w-0 flex-1 items-center gap-3">
                      <Checkbox checked={(given[r.id] ?? 0) > 0} onChange={e => setGiven(g => ({ ...g, [r.id]: e.target.checked ? Math.max(1, g[r.id] || 1) : 0 }))} />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{r.name}</span>
                        <span className="block text-[13px] text-ink-soft">{r.ext ?? t('person.noId')}{prev && <> · <span className="text-[#7a5200]">{t('stk.alreadyGot', { n: prev.reduce((a, x) => a + x.quantity, 0), date: fmtDate(prev[0].moved_on) })}</span></>}</span>
                      </span>
                    </label>
                    <div className="w-20 shrink-0"><Input aria-label={t('stk.howManyFor', { name: r.name })} inputMode="numeric" className="text-right tabular-nums" value={String(given[r.id] ?? 0)}
                      onChange={e => { const n = parseInt(e.target.value.replace(/\D/g, '') || '0', 10); setGiven(g => ({ ...g, [r.id]: Math.min(n, 99) })) }} /></div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}
      {err && <p role="alert" className="text-[14px] text-alert">{t(err, { n: have ?? 0 })}</p>}
      <div className="sticky bottom-0 -mx-4 flex gap-3 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur">
        <Button type="button" disabled={busy} onClick={save}>{busy ? t('common.saving') : t('stk.saveDist', { n: total })}</Button>
        <ButtonLink to="/stock" variant="quiet">{t('common.cancel')}</ButtonLink>
      </div>
    </div>
  )
}
