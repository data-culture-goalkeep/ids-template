import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSession } from '../../lib/session'
import { useAllowedValues, useSetup } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { useUnsavedForm } from '../../lib/unsaved'
import { todayIso, useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { balances, moveProblems, saveMove, type Item, type MoveForm, type MoveKind, type Movement } from '../../lib/stock'
import { Button, ButtonLink, Field, Input, Notice, Section, Select } from '../../components/ui'
import { Lookup } from '../../components/Lookup'

/** The kinds of movement recorded here; handing items to students has its own screen. */
const KINDS: MoveKind[] = ['received', 'dispatched', 'returned', 'damaged', 'lost', 'stock_check']

export function StockMove() {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const t = useT()
  const setup = useSetup(client_id)
  const av = useAllowedValues(['movement_type'], lang)
  const items = useRows<Item>('inventory_item', { client_id }, { enabled: !!client_id })
  const moves = useRows<Movement>('stock_movement', { client_id }, { enabled: !!client_id })
  const { access, isLoading } = useModuleAccess()
  const blank: MoveForm = { kind: '', item: '', site: '', to_site: '', quantity: '', moved_on: todayIso(), note: '' }
  const [f, setF] = useState<MoveForm>(blank)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const { bind, guard, saved } = useUnsavedForm()
  const onHand = useMemo(() => balances(moves.data ?? []), [moves.data])
  const set = (k: keyof MoveForm) => (v: string) => { setF(x => ({ ...x, [k]: v })); setErrors(({ [k]: _, ...rest }) => rest) }

  if (isLoading || setup.isLoading || items.isLoading || moves.isLoading || av.isLoading) return <p>{t('common.loading')}</p>
  if (access('inventory') !== 'editable') return <Notice kind="error">{access('inventory') === 'hidden' ? t('mod.noAccess') : t('mod.readOnly')}</Notice>
  const sites = setup.data?.sites ?? []
  const item = items.data?.find(i => i.id === f.item)
  const have = f.site && f.item ? onHand(f.site, f.item) : null
  const e = (k: string) => errors[k] ? t(errors[k], { n: have ?? 0 }) : undefined

  async function save() {
    setMsg(null)
    const errs = moveProblems(f, have ?? 0)
    setErrors(errs); if (Object.keys(errs).length) { document.querySelector<HTMLElement>('[aria-invalid=true]')?.focus(); return }
    setBusy(true)
    try {
      await saveMove(f, have ?? 0, client_id!)
      saved()
      setMsg({ kind: 'success', text: t('stk.moveSaved', { item: item?.name ?? '' }) })
      setF({ ...blank, kind: f.kind, site: f.site, moved_on: f.moved_on })
    } catch (x: any) { setMsg({ kind: 'error', text: t('adm.saveError', { msg: x.message ?? String(x) }) }) } finally { setBusy(false) }
  }

  return (
    <div {...bind} className="mx-auto max-w-3xl space-y-4">
      {guard}
      <p><Link to="/stock" className="text-forest underline-offset-2 hover:underline">{t('stk.back')}</Link></p>
      <div><h1 className="text-2xl font-bold">{t('nav.recordMove')}</h1><p className="text-ink-soft">{t('stk.moveSub')}</p></div>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      <fieldset disabled={busy} className="space-y-4">
        <Section title={t('stk.whatHappened')}>
          <Field label={t('stk.kind')} info={t('info.stockKind')} required error={e('kind')}>
            <Select aria-invalid={!!e('kind')} value={f.kind} placeholder={t('common.choose')} options={av.options('movement_type').filter(o => KINDS.includes(o.value as MoveKind)).map(o => ({ ...o, label: t(`stk.kind.${o.value}`) }))} onChange={ev => set('kind')(ev.target.value)} />
          </Field>
          <Field label={t('f.date')} required error={e('moved_on')}><Input type="date" aria-invalid={!!e('moved_on')} max={todayIso()} value={f.moved_on} onChange={ev => set('moved_on')(ev.target.value)} /></Field>
          <Field label={t('stk.item')} required error={e('item')}>
            <Lookup label={t('stk.item')} invalid={!!e('item')} value={f.item} options={(items.data ?? []).filter(i => !i.attributes?.retired).map(i => ({ value: i.id, label: i.name, hint: i.unit ?? undefined }))} onChange={set('item')} />
          </Field>
          <Field label={f.kind === 'dispatched' ? t('stk.fromSchool') : t('f.site')} required error={e('site')}>
            <Lookup label={f.kind === 'dispatched' ? t('stk.fromSchool') : t('f.site')} invalid={!!e('site')} value={f.site} options={sites.map(s => ({ value: s.id, label: s.name }))} onChange={set('site')} />
          </Field>
          {f.kind === 'dispatched' && (
            <Field label={t('stk.toSchool')} required error={e('to_site')}>
              <Lookup label={t('stk.toSchool')} invalid={!!e('to_site')} value={f.to_site} options={sites.filter(s => s.id !== f.site).map(s => ({ value: s.id, label: s.name }))} onChange={set('to_site')} />
            </Field>
          )}
          <Field label={f.kind === 'stock_check' ? t('stk.countedLabel') : t('stk.quantity')} required error={e('quantity')}
            hint={have != null ? t('stk.haveNow', { n: have, unit: item?.unit ?? '' }) : undefined}>
            <Input inputMode="numeric" aria-invalid={!!e('quantity')} value={f.quantity} onChange={ev => set('quantity')(ev.target.value)} />
          </Field>
          <div className="sm:col-span-2">
            <Field label={t('stk.note')} required={f.kind === 'damaged' || f.kind === 'lost'} error={e('note')}><Input aria-invalid={!!e('note')} value={f.note} onChange={ev => set('note')(ev.target.value)} /></Field>
          </div>
        </Section>
        {f.kind === 'stock_check' && have != null && f.quantity.trim() !== '' && Number.isInteger(Number(f.quantity)) && (
          <Notice>{t('stk.countDiff', { d: (Number(f.quantity) - have > 0 ? '+' : '') + (Number(f.quantity) - have) })}</Notice>
        )}
      </fieldset>
      <div className="sticky bottom-0 -mx-4 flex gap-3 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur">
        <Button type="button" disabled={busy} onClick={save}>{busy ? t('common.saving') : t('stk.saveMove')}</Button>
        <ButtonLink to="/stock" variant="quiet">{t('common.cancel')}</ButtonLink>
      </div>
    </div>
  )
}
