import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useSession } from '../../lib/session'
import { fmtDate, useAllowedValues, useEnrollments, useSetup } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { useUnsavedChanges } from '../../lib/unsaved'
import { todayIso, useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { editProblems, effect, saveEdit, transferPair, type EditForm, type Item, type Movement } from '../../lib/stock'
import { Button, ButtonLink, Field, Input, Notice, Section } from '../../components/ui'
import { AuditInfo } from '../../components/AuditInfo'

/** Correct one row of the stock history: its date, quantity (or the number counted) and note. */
export function StockChange() {
  const { moveId = '' } = useParams()
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const t = useT()
  const nav = useNavigate()
  const setup = useSetup(client_id)
  const av = useAllowedValues(['movement_type'], lang)
  const items = useRows<Item>('inventory_item', { client_id }, { enabled: !!client_id })
  const moves = useRows<Movement>('stock_movement', { client_id }, { enabled: !!client_id })
  const enr = useEnrollments(client_id, setup.data?.currentYear?.id)
  const { access, isLoading } = useModuleAccess()
  const m = moves.data?.find(x => x.id === moveId)
  const start: EditForm | null = m ? { moved_on: m.moved_on ?? '', quantity: String(m.movement_type === 'stock_check' ? m.attributes?.counted ?? '' : m.quantity), note: m.attributes?.note ?? '' } : null
  const [f, setF] = useState<EditForm | null>(null)
  const form = f ?? start
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const dirty = !!f && !!start && JSON.stringify(f) !== JSON.stringify(start)
  const { guard, allow } = useUnsavedChanges(dirty)
  // What the school would hold without this row, so a correction can be checked against real stock.
  const without = useMemo(() => {
    if (!m || !moves.data) return 0
    return moves.data.filter(x => x.site_id === m.site_id && x.inventory_item_id === m.inventory_item_id && x.id !== m.id).reduce((a, x) => a + effect(x), 0)
  }, [m, moves.data])

  if (isLoading || setup.isLoading || items.isLoading || moves.isLoading || av.isLoading) return <p>{t('common.loading')}</p>
  if (access('inventory') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  if (!m || !form) return <div className="space-y-3"><p><Link to="/stock" className="text-forest underline-offset-2 hover:underline">{t('stk.back')}</Link></p><Notice kind="error">{t('stk.moveNotFound')}</Notice></div>
  const canEdit = access('inventory') === 'editable'
  const item = items.data?.find(i => i.id === m.inventory_item_id)
  const siteName = (id: string | null) => setup.data?.sites.find(s => s.id === id)?.name ?? '—'
  const pair = transferPair(m, moves.data ?? [])
  const person = m.recipient_person_id ? enr.data?.find(e => e.person.id === m.recipient_person_id)?.person.person_pii?.full_name : null
  const set = (k: keyof EditForm) => (v: string) => { setF({ ...form, [k]: v }); setErrors(({ [k]: _, ...rest }) => rest) }
  const e = (k: string) => errors[k] ? t(errors[k], { n: without }) : undefined
  const counting = m.movement_type === 'stock_check'

  async function save() {
    setErr(null)
    const errs = editProblems(m!, form!, without)
    setErrors(errs); if (Object.keys(errs).length) { document.querySelector<HTMLElement>('[aria-invalid=true]')?.focus(); return }
    setBusy(true)
    try { allow(); await saveEdit(m!, form!, without, moves.data ?? []); nav('/stock?edited=1') }
    catch (x: any) { allow(false); setErr(t('adm.saveError', { msg: x.message ?? String(x) })) } finally { setBusy(false) }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {guard}
      <p><Link to="/stock" className="text-forest underline-offset-2 hover:underline">{t('stk.back')}</Link></p>
      <div>
        <h1 className="text-2xl font-bold">{t('stk.editTitle', { item: item?.name ?? '' })}</h1>
        <p className="text-ink-soft">{av.label('movement_type', m.movement_type)} · {siteName(m.site_id)}{person ? ` · ${t('stk.givenTo', { name: person })}` : ''}</p>
      </div>
      {err && <Notice kind="error">{err}</Notice>}
      {pair && <Notice>{t('stk.pairNote', { school: siteName(pair.site_id), date: fmtDate(pair.moved_on) })}</Notice>}
      <fieldset disabled={busy || !canEdit} className="space-y-4">
        <Section title={t('stk.whatHappened')}>
          <Field label={t('f.date')} required error={e('moved_on')}><Input type="date" max={todayIso()} aria-invalid={!!e('moved_on')} value={form.moved_on} onChange={ev => set('moved_on')(ev.target.value)} /></Field>
          <Field label={counting ? t('stk.countedLabel') : t('stk.quantity')} required error={e('quantity')}
            hint={t('stk.withoutThis', { n: without, unit: item?.unit ?? '' })}>
            <Input inputMode="numeric" aria-invalid={!!e('quantity')} value={form.quantity} onChange={ev => set('quantity')(ev.target.value)} />
          </Field>
          <div className="sm:col-span-2">
            <Field label={t('stk.note')} required={m.movement_type === 'damaged' || m.movement_type === 'lost'} error={e('note')}><Input aria-invalid={!!e('note')} value={form.note} onChange={ev => set('note')(ev.target.value)} /></Field>
          </div>
        </Section>
        <p className="text-[13px] text-ink-soft">{t('stk.kindFixed')}</p>
      </fieldset>
      <AuditInfo row={m} />
      {canEdit && (
        <div className="sticky bottom-0 -mx-4 flex gap-3 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur">
          <Button disabled={busy} onClick={save}>{busy ? t('common.saving') : t('stf.saveChanges')}</Button>
          <ButtonLink to="/stock" variant="quiet">{t('common.cancel')}</ButtonLink>
        </div>
      )}
    </div>
  )
}
