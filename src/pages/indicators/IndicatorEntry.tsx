import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useSession } from '../../lib/session'
import { useAllowedValues, useSetup } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { useUnsavedForm } from '../../lib/unsaved'
import { useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { fmtValue, reportableMonths, saveMonth, targetFor, valueProblem, type Indicator, type Month, type Outcome, type Target, type Value } from '../../lib/indicators'
import { Badge, Button, Field, Input, Notice } from '../../components/ui'
import { Lookup } from '../../components/Lookup'
import { AuditInfo } from '../../components/AuditInfo'

/**
 * One school's numbers for one month. Save as a draft while collecting; submit when every indicator has a number;
 * someone other than the person who submitted then verifies it (or sends it back with a note), which locks it.
 */
export function IndicatorEntry() {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const t = useT()
  const [params, setParams] = useSearchParams()
  const setup = useSetup(client_id)
  const av = useAllowedValues(['value_status'], lang)
  const months = useRows<Month>('time_period', { client_id, period_type: 'month' }, { enabled: !!client_id })
  const outcomes = useRows<Outcome>('outcome', { client_id }, { enabled: !!client_id, order: 'sort_order' })
  const inds = useRows<Indicator>('indicator', { client_id, status: 'active' }, { enabled: !!client_id })
  const targets = useRows<Target>('target', { client_id }, { enabled: !!client_id })
  const vals = useRows<Value>('indicator_value', { client_id }, { enabled: !!client_id })
  const { access, isLoading } = useModuleAccess()

  const ms = useMemo(() => reportableMonths(months.data ?? []), [months.data])
  const month = ms.find(m => m.id === params.get('month')) ?? ms[0]
  const sites = setup.data?.sites ?? []
  const site = sites.find(s => s.id === params.get('school')) ?? sites[0]
  // Kept here, not in the form: after a save the form starts again from the stored values, and the message must survive that.
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const pick = (k: 'month' | 'school', v: string) => { setMsg(null); setParams({ month: month?.id ?? '', school: site?.id ?? '', [k]: v }, { replace: true }) }

  if (isLoading || setup.isLoading || months.isLoading || inds.isLoading || vals.isLoading || targets.isLoading || outcomes.isLoading || av.isLoading) return <p>{t('common.loading')}</p>
  if (access('mel_framework') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  if (!month || !site) return <Notice>{t('ind.noMonths')}</Notice>
  // Only indicators someone types in; calculated ones fill themselves.
  const list = (inds.data ?? []).filter(i => i.data_source !== 'calculated').sort((a, b) => (a.attributes?.sort ?? 99) - (b.attributes?.sort ?? 99))
  const prev = ms[ms.findIndex(m => m.id === month.id) + 1]
  const mine = (vals.data ?? []).filter(v => v.time_period_id === month.id && v.site_id === site.id)
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <p><Link to={`/indicators?month=${month.id}`} className="text-forest underline-offset-2 hover:underline">{t('ind.back')}</Link></p>
      <h1 className="text-2xl font-bold">{t('ind.enterTitle')}</h1>
      <div className="grid gap-3 rounded-lg border border-line bg-white p-4 sm:grid-cols-2">
        <Field label={t('f.month')}><Lookup label={t('f.month')} value={month.id} options={ms.map(m => ({ value: m.id, label: m.name }))} onChange={v => pick('month', v)} /></Field>
        <Field label={t('f.site')}><Lookup label={t('f.site')} value={site.id} options={sites.map(s => ({ value: s.id, label: s.name }))} onChange={v => pick('school', v)} /></Field>
      </div>
      <MonthForm key={`${month.id}|${site.id}|${mine.map(v => v.id + v.status + v.value).join()}`} month={month} siteId={site.id} siteName={site.name}
        list={list} outcomes={outcomes.data ?? []} targets={targets.data ?? []} existing={mine}
        previous={(vals.data ?? []).filter(v => v.time_period_id === prev?.id && v.site_id === site.id)}
        av={av} canEdit={access('mel_framework') === 'editable'} programId={setup.data?.programs[0]?.id ?? null} msg={msg} setMsg={setMsg} />
    </div>
  )
}

type Msg = { kind: 'success' | 'error'; text: string } | null
function MonthForm({ month, siteId, siteName, list, outcomes, targets, existing, previous, av, canEdit, programId, msg, setMsg }: {
  month: Month; siteId: string; siteName: string; list: Indicator[]; outcomes: Outcome[]; targets: Target[]; existing: Value[]; previous: Value[]
  av: ReturnType<typeof useAllowedValues>; canEdit: boolean; programId: string | null; msg: Msg; setMsg: (m: Msg) => void
}) {
  const { appUser } = useSession()
  const t = useT()
  const byInd = (vs: Value[], id: string) => vs.find(v => v.indicator_id === id) ?? null
  const [raw, setRaw] = useState<Record<string, string>>(() => Object.fromEntries(list.map(i => [i.id, byInd(existing, i.id)?.value?.toString() ?? ''])))
  const [notes, setNotes] = useState<Record<string, string>>(() => Object.fromEntries(list.map(i => [i.id, byInd(existing, i.id)?.note ?? ''])))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const { bind, guard, saved } = useUnsavedForm()

  const statuses = new Set(existing.map(v => v.status ?? 'draft'))
  const status = !existing.length ? null : statuses.has('rejected') ? 'rejected' : statuses.has('draft') ? 'draft' : statuses.has('submitted') ? 'submitted' : 'verified'
  const locked = status === 'verified'
  const submittedByMe = existing.some(v => v.status === 'submitted' && v.last_updated_by === appUser?.id)
  const editable = canEdit && !locked && status !== 'submitted'
  const sentBackNote = existing.find(v => v.status === 'rejected' && v.note)?.note

  async function save(next: 'draft' | 'submitted' | 'verified' | 'rejected') {
    setMsg(null)
    const errs: Record<string, string> = {}
    for (const i of list) { const p = valueProblem(raw[i.id], i.unit); if (p) errs[i.id] = p }
    if (next === 'submitted') for (const i of list) if (!errs[i.id] && raw[i.id].trim() === '') errs[i.id] = 'v.needForSubmit'
    if (next === 'rejected' && !list.some(i => notes[i.id].trim())) errs._ = 'v.sendBackNote'
    setErrors(errs)
    if (Object.keys(errs).length) { document.querySelector<HTMLElement>('[aria-invalid=true]')?.focus(); return }
    setBusy(true)
    try {
      const n = await saveMonth(list.map(i => ({ indicator: i, raw: raw[i.id], note: notes[i.id], existing: byInd(existing, i.id) })), next, { clientId: appUser!.client_id, month, siteId, programId })
      saved()
      setMsg({ kind: 'success', text: t(`ind.saved.${next}`, { n, school: siteName, month: month.name }) })
    } catch (x: any) { setMsg({ kind: 'error', text: t('adm.saveError', { msg: x.message ?? String(x) }) }) } finally { setBusy(false) }
  }

  const groups = [...outcomes.map(o => ({ o, items: list.filter(i => i.outcome_id === o.id) })), { o: null as Outcome | null, items: list.filter(i => !i.outcome_id) }].filter(g => g.items.length)
  const dir = (i: Indicator) => i.direction === 'lower_is_better' ? '≤' : i.direction === 'higher_is_better' ? '≥' : ''
  return (
    <div {...bind} className="space-y-4">
      {guard}
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-lg font-semibold">{siteName} · {month.name}</h2>
        {status ? <Badge value={status} label={av.label('value_status', status)} /> : <span className="text-[14px] text-ink-soft">{t('ind.notStarted')}</span>}
      </div>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      {locked && <Notice>{t('ind.lockedNote')}</Notice>}
      {status === 'submitted' && <Notice>{submittedByMe ? t('ind.waitingOther') : t('ind.reviewNote')}</Notice>}
      {status === 'rejected' && <Notice kind="error">{t('ind.sentBack')}{sentBackNote ? ` “${sentBackNote}”` : ''}</Notice>}
      {!canEdit && <Notice>{t('mod.readOnly')}</Notice>}

      {groups.map(({ o, items }) => (
        <section key={o?.id ?? 'none'} className="rounded-lg border border-line bg-white p-4 sm:p-5" aria-labelledby={`g-${o?.id}`}>
          <h3 id={`g-${o?.id}`} className="mb-3 font-semibold">{o ? `${o.code} · ${o.name}` : t('ind.otherIndicators')}</h3>
          <ul className="space-y-4">
            {items.map(i => {
              const tgt = targetFor(targets, i.id, siteId, month.start_date), last = byInd(previous, i.id)?.value
              return (
                <li key={i.id} className="grid gap-2 sm:grid-cols-[1fr_9rem] sm:items-start">
                  <div>
                    <p className="font-medium"><span className="mr-1 text-ink-soft">{i.code}</span>{i.name}</p>
                    {i.definition && <p className="text-[13px] text-ink-soft">{i.definition}</p>}
                    <p className="text-[13px] text-ink-soft">
                      {tgt != null && t('ind.targetHint', { v: `${dir(i)} ${fmtValue(tgt, i.unit)}` })}
                      {last != null && <> · {t('ind.lastMonth', { v: fmtValue(last, i.unit) })}</>}
                    </p>
                    {(editable || notes[i.id]) && (
                      <label className="mt-2 block text-[13px]">
                        <span className="sr-only">{t('ind.noteFor', { name: i.name })}</span>
                        <Input placeholder={t('ind.notePlaceholder')} disabled={!editable && !(canEdit && status === 'submitted' && !submittedByMe)} className="min-h-9 text-[14px]"
                          value={notes[i.id]} onChange={e => setNotes(n => ({ ...n, [i.id]: e.target.value }))} />
                      </label>
                    )}
                  </div>
                  <Field label={i.unit === 'percent' ? t('ind.valuePercent') : t('ind.value')} error={errors[i.id] ? t(errors[i.id]) : undefined}>
                    <Input inputMode="decimal" aria-invalid={!!errors[i.id]} disabled={!editable || busy} className="text-right tabular-nums"
                      aria-label={`${i.name} (${i.unit ?? ''})`} value={raw[i.id]} onChange={e => setRaw(r => ({ ...r, [i.id]: e.target.value }))} />
                  </Field>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      {errors._ && <p role="alert" className="text-[14px] text-alert">{t(errors._)}</p>}

      {(editable || (canEdit && status === 'submitted' && !submittedByMe)) && (
        <div className="sticky bottom-0 -mx-4 flex flex-wrap gap-3 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur">
          {editable && <>
            <Button type="button" disabled={busy} onClick={() => save('submitted')}>{t('ind.submit')}</Button>
            <Button type="button" variant="quiet" disabled={busy} onClick={() => save('draft')}>{t('ind.saveDraft')}</Button>
          </>}
          {status === 'submitted' && !submittedByMe && <>
            <Button type="button" disabled={busy} onClick={() => save('verified')}>{t('ind.verify')}</Button>
            <Button type="button" variant="quiet" disabled={busy} onClick={() => save('rejected')}>{t('ind.sendBack')}</Button>
          </>}
        </div>
      )}
      <AuditInfo row={[...existing].sort((a, b) => String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')))[0]} />
    </div>
  )
}
