import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { TriangleAlert } from 'lucide-react'
import { useSession } from '../../lib/session'
import { fmtDate, useAllowedValues, useEnrollments, useSetup } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { balances, effect, isLow, type Item, type Movement } from '../../lib/stock'
import { ButtonLink, Field, LastUpdated, Notice, SearchInput, Select, latest } from '../../components/ui'
import { Lookup } from '../../components/Lookup'
import { FilterSummary, usePaged } from '../../components/ListTools'

/** What each school holds, what is running low, and everything that came in or went out. */
export function StockOverview() {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const t = useT()
  const setup = useSetup(client_id)
  const av = useAllowedValues(['movement_type'], lang)
  const items = useRows<Item>('inventory_item', { client_id }, { enabled: !!client_id })
  const moves = useRows<Movement>('stock_movement', { client_id }, { enabled: !!client_id, order: 'moved_on', desc: true })
  const enr = useEnrollments(client_id, setup.data?.currentYear?.id)
  const { access } = useModuleAccess()
  const [site, setSite] = useState('')
  const [kind, setKind] = useState('')
  const [q, setQ] = useState('')
  const [params] = useSearchParams()

  const onHand = useMemo(() => balances(moves.data ?? []), [moves.data])
  const people = useMemo(() => new Map((enr.data ?? []).map(e => [e.person.id, e.person.person_pii?.full_name ?? ''])), [enr.data])

  const sites = setup.data?.sites ?? []
  const siteName = (id: string | null) => sites.find(s => s.id === id)?.name ?? '—'
  const live = (items.data ?? []).filter(i => !i.attributes?.retired).sort((a, b) => a.name.localeCompare(b.name))
  const itemName = (id: string) => items.data?.find(i => i.id === id)?.name ?? '—'
  const low = live.flatMap(i => sites.filter(s => isLow(onHand(s.id, i.id), i)).map(s => ({ i, s })))
  const needle = q.trim().toLowerCase()
  const shown = (moves.data ?? []).filter(m => (!site || m.site_id === site) && (!kind || m.movement_type === kind) &&
    (!needle || [itemName(m.inventory_item_id), siteName(m.site_id), people.get(m.recipient_person_id ?? ''), m.attributes?.note].some(x => x?.toLowerCase().includes(needle))))
  const { pageRows, pager, anchor } = usePaged(shown, 'stock-history', [site, kind, q])
  if (setup.isLoading || items.isLoading || moves.isLoading || av.isLoading) return <p>{t('common.loading')}</p>
  if (access('inventory') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  const what = (m: Movement) => {
    const label = av.label('movement_type', m.movement_type)
    if (m.movement_type === 'issued' && m.recipient_person_id) return t('stk.issuedTo', { name: people.get(m.recipient_person_id) || t('common.unnamed') })
    if (m.movement_type === 'dispatched') return t('stk.sentTo', { school: siteName(m.recipient_site_id) })
    if (m.movement_type === 'received' && m.attributes?.from_site_id) return t('stk.receivedFrom', { school: siteName(m.attributes.from_site_id) })
    if (m.movement_type === 'stock_check') return t('stk.counted', { n: m.attributes?.counted ?? '?' })
    return label
  }
  const canEdit = access('inventory') === 'editable'

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold">{t('stk.title')}</h1>
          <p className="text-ink-soft">{t('stk.sub')}</p>
          <LastUpdated at={latest(moves.data)} />
        </div>
        {canEdit && <div className="flex gap-2">
          <ButtonLink to="/stock/distribute">{t('nav.distribute')}</ButtonLink>
          <ButtonLink to="/stock/move" variant="quiet">{t('nav.recordMove')}</ButtonLink>
        </div>}
      </div>
      {params.get('edited') && <Notice kind="success">{t('stk.edited')}</Notice>}
      {low.length > 0 && (
        <Notice kind="error"><TriangleAlert aria-hidden className="mr-1 inline size-4" />{t('stk.lowCount', { n: low.length })} {low.slice(0, 4).map(x => `${x.i.name} (${x.s.name.replace(/^ZP School /, '')})`).join(', ')}{low.length > 4 ? '…' : ''}</Notice>
      )}

      <section aria-labelledby="onhand-h" className="overflow-hidden rounded-lg border border-line bg-white">
        <h2 id="onhand-h" className="border-b border-line bg-paper px-4 py-2 font-semibold">{t('stk.onHand')}</h2>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[36rem] text-left text-[15px]">
            <thead className="text-[13px] text-ink-soft">
              <tr><th scope="col" className="px-4 py-2 font-medium">{t('stk.item')}</th>
                {sites.map(s => <th key={s.id} scope="col" className="px-3 py-2 text-right font-medium">{s.name.replace(/^ZP School /, '')}</th>)}
                <th scope="col" className="px-4 py-2 text-right font-medium">{t('stk.total')}</th></tr>
            </thead>
            <tbody>
              {live.map(i => (
                <tr key={i.id} className="border-t border-line">
                  <th scope="row" className="px-4 py-2 font-normal">{i.name}{i.attributes?.reorder_level != null && <span className="block text-[12px] text-ink-soft">{t('stk.reorderAt', { n: i.attributes.reorder_level })}</span>}</th>
                  {sites.map(s => {
                    const n = onHand(s.id, i.id), lowHere = isLow(n, i)
                    return <td key={s.id} className={`px-3 py-2 text-right tabular-nums ${lowHere ? 'font-semibold text-alert' : ''}`}>
                      {n}{lowHere && <TriangleAlert aria-label={t('stk.low')} className="ml-1 inline size-4" />}</td>
                  })}
                  <td className="px-4 py-2 text-right font-semibold tabular-nums">{sites.reduce((a, s) => a + onHand(s.id, i.id), 0)} <span className="font-normal text-ink-soft">{i.unit ?? ''}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="moves-h" className="space-y-3">
        <h2 id="moves-h" className="text-lg font-semibold">{t('stk.history')}</h2>
        <div className="grid gap-3 rounded-lg border border-line bg-white p-3 sm:grid-cols-3">
          <Field label={t('cas.search')}>
            <SearchInput placeholder={t('stk.searchPlaceholder')} value={q} onChange={e => setQ(e.target.value)} />
          </Field>
          <Field label={t('f.site')}><Lookup label={t('f.site')} value={site} allLabel={t('ind.allSchools')} options={sites.map(s => ({ value: s.id, label: s.name }))} onChange={setSite} /></Field>
          <Field label={t('stk.kind')}><Select value={kind} placeholder={t('stk.anyKind')} options={av.options('movement_type')} onChange={e => setKind(e.target.value)} /></Field>
        </div>
        <FilterSummary shown={shown.length} total={(moves.data ?? []).length} onReset={() => { setSite(''); setKind(''); setQ('') }} chips={[
          ...(q.trim() ? [{ label: `${t('cas.search')}: ${q.trim()}`, onRemove: () => setQ('') }] : []),
          ...(site ? [{ label: `${t('f.site')}: ${siteName(site)}`, onRemove: () => setSite('') }] : []),
          ...(kind ? [{ label: `${t('stk.kind')}: ${av.label('movement_type', kind)}`, onRemove: () => setKind('') }] : []),
        ]} />
        {anchor}
        {shown.length === 0 ? <Notice>{t('stk.noMoves')}</Notice> : (
          <div className="relative overflow-x-auto rounded-lg border border-line bg-white lg:overflow-clip">
            <table className="w-full min-w-[40rem] text-left text-[15px]">
              <thead className="sticky top-[var(--app-header,0px)] z-10 border-b border-line bg-paper text-[14px] text-ink-soft">
                <tr><th scope="col" className="px-4 py-2 font-medium">{t('f.date')}</th><th scope="col" className="px-3 py-2 font-medium">{t('stk.item')}</th>
                  <th scope="col" className="px-3 py-2 font-medium">{t('f.site')}</th><th scope="col" className="px-3 py-2 font-medium">{t('stk.whatHappened')}</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">{t('stk.change')}</th></tr>
              </thead>
              <tbody>
                {pageRows.map(m => {
                  const d = effect(m)
                  return (
                    <tr key={m.id} className="relative border-b border-line last:border-0 align-top hover:bg-paper">
                      {/* The date is the row's link to correct it; it stretches over the whole row. */}
                      <td className="whitespace-nowrap px-4 py-2 tabular-nums"><Link to={`/stock/changes/${m.id}`} aria-label={t('stk.openChange', { item: itemName(m.inventory_item_id), date: fmtDate(m.moved_on) })} className="after:absolute after:inset-0">{fmtDate(m.moved_on)}</Link></td>
                      <td className="px-3 py-2">{itemName(m.inventory_item_id)}</td>
                      <td className="px-3 py-2">{siteName(m.site_id)}</td>
                      <td className="px-3 py-2">{what(m)}{m.attributes?.note && <span className="block text-[13px] text-ink-soft">{m.attributes.note}</span>}</td>
                      <td className={`px-4 py-2 text-right font-medium tabular-nums ${d < 0 ? 'text-alert' : d > 0 ? 'text-forest' : ''}`}>{d > 0 ? `+${d}` : d}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {pager}
      </section>
    </div>
  )
}
