import { useMemo, useState } from 'react'
import { EditButton, useReadMode } from '../../components/ReadMode'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useSession } from '../../lib/session'
import { fmtDate, useAllowedValues, useEnrollments, useSetup } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { saveRows, todayIso, useRows, uuid, type Change } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { useUnsavedChanges } from '../../lib/unsaved'
import { track } from '../../lib/analytics'
import { Button, Checkbox, Field, Input, Notice, SearchInput, Segmented, Select } from '../../components/ui'
import { Lookup } from '../../components/Lookup'
import { FilterSummary, usePaged } from '../../components/ListTools'
import { RecordPanel, useRecordPanel } from '../../components/RecordPanel'
import { AuditInfo } from '../../components/AuditInfo'

export type Item = {
  id: string; title: string; content_type: string; program_id: string | null; subject_id: string | null; language: string | null
  version: string | null; released_on: string | null; url: string | null; attributes: { retired?: boolean } | null
  created_at?: string | null; created_by?: string | null; updated_at?: string | null; last_updated_by?: string | null
}
export type Delivery = {
  id: string; content_item_id: string; person_id: string | null; cohort_id: string | null; site_id: string | null; channel: string | null
  shared_on: string; received_on: string | null; used_on: string | null
}
type Subject = { id: string; name: string }

export const LANGS = ['English', 'Hindi', 'Marathi', 'Tamil', 'Assamese', 'Kannada', 'Bengali', 'Telugu', 'Gujarati', 'Odia', 'Urdu']
const pct = (a: number, b: number) => b ? Math.round((a / b) * 100) : 0

function useContentData() {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const setup = useSetup(client_id)
  const av = useAllowedValues(['content_type', 'channel'], lang)
  const items = useRows<Item>('content_item', { client_id }, { enabled: !!client_id })
  const dels = useRows<Delivery>('content_delivery', { client_id }, { enabled: !!client_id })
  const subjects = useRows<Subject>('subject', { client_id }, { enabled: !!client_id })
  return { client_id, setup, av, items, dels, subjects, loading: setup.isLoading || av.isLoading || items.isLoading || dels.isLoading }
}

/** The library of lessons, videos and worksheets, with how widely each was shared and how much of it got used. */
export function ContentList() {
  const t = useT()
  const nav = useNavigate()
  const d = useContentData()
  const { access, isLoading } = useModuleAccess()
  const panel = useRecordPanel()
  const [q, setQ] = useState('')
  const [type, setType] = useState('')
  const [language, setLanguage] = useState('')
  const [program, setProgram] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const all = useMemo(() => (d.items.data ?? []).filter(i => !i.attributes?.retired), [d.items.data])
  const stats = useMemo(() => {
    const m = new Map<string, { shared: number; used: number; last: string }>()
    for (const x of d.dels.data ?? []) {
      const s = m.get(x.content_item_id) ?? { shared: 0, used: 0, last: '' }
      s.shared++; if (x.used_on) s.used++; if (x.shared_on > s.last) s.last = x.shared_on
      m.set(x.content_item_id, s)
    }
    return m
  }, [d.dels.data])
  const needle = q.trim().toLowerCase()
  const shown = useMemo(() => all.filter(i => (!type || i.content_type === type) && (!language || i.language === language) && (!program || i.program_id === program)
    && (!needle || [i.title, i.version].some(x => x?.toLowerCase().includes(needle)))).sort((a, b) => a.title.localeCompare(b.title)), [all, type, language, program, needle])
  const { pageRows, pager, anchor } = usePaged(shown, 'content', [q, type, language, program])

  if (isLoading || d.loading) return <p>{t('common.loading')}</p>
  if (d.items.error) return <Notice kind="error">{t('adm.loadError', { msg: d.items.error.message })}</Notice>
  if (access('content') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  const canEdit = access('content') === 'editable'
  const programs = d.setup.data?.programs ?? []
  const progName = (id: string | null) => programs.find(p => p.id === id)?.name ?? ''
  const totalShared = [...stats.values()].reduce((a, s) => a + s.shared, 0)
  const totalUsed = [...stats.values()].reduce((a, s) => a + s.used, 0)
  const neverShared = all.filter(i => !stats.get(i.id)).length
  const sel = panel.open === 'new' ? null : all.find(i => i.id === panel.open) ?? null

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('cnt.title')}</h1>
          <p className="text-ink-soft">{t('cnt.sub', { n: all.length, used: pct(totalUsed, totalShared) })}{neverShared > 0 && <> · {t('cnt.neverShared', { n: neverShared })}</>}</p>
        </div>
        {canEdit && <Button onClick={() => panel.show('new')}>{t('nav.addContent')}</Button>}
      </div>
      {msg && <Notice kind="success">{msg}</Notice>}
      <div className="grid gap-3 rounded-lg border border-line bg-white p-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={t('cas.search')}><SearchInput placeholder={t('cnt.searchPlaceholder')} value={q} onChange={e => setQ(e.target.value)} /></Field>
        <Field label={t('cnt.type')}><Select value={type} placeholder={t('cnt.anyType')} options={d.av.options('content_type')} onChange={e => setType(e.target.value)} /></Field>
        <Field label={t('cnt.language')}><Select value={language} placeholder={t('cnt.anyLanguage')} options={[...new Set(all.map(i => i.language).filter(Boolean) as string[])].sort().map(l => ({ value: l, label: l }))} onChange={e => setLanguage(e.target.value)} /></Field>
        <Field label={t('cnt.program')}><Select value={program} placeholder={t('cnt.anyProgram')} options={programs.map(p => ({ value: p.id, label: p.name }))} onChange={e => setProgram(e.target.value)} /></Field>
      </div>
      <FilterSummary shown={shown.length} total={all.length} onReset={() => { setQ(''); setType(''); setLanguage(''); setProgram('') }} chips={[
        ...(needle ? [{ label: `${t('cas.search')}: ${q.trim()}`, onRemove: () => setQ('') }] : []),
        ...(type ? [{ label: `${t('cnt.type')}: ${d.av.label('content_type', type)}`, onRemove: () => setType('') }] : []),
        ...(language ? [{ label: `${t('cnt.language')}: ${language}`, onRemove: () => setLanguage('') }] : []),
        ...(program ? [{ label: `${t('cnt.program')}: ${progName(program)}`, onRemove: () => setProgram('') }] : []),
      ]} />
      {anchor}
      {shown.length === 0 ? <Notice>{all.length ? t('cnt.noneMatch') : t('cnt.none')}</Notice> : <>
        <ul className="space-y-2 sm:hidden">
          {pageRows.map(i => { const s = stats.get(i.id); return (
            <li key={i.id}>
              <button type="button" onClick={() => nav(`/content/${i.id}`)} className="block w-full rounded-lg border border-line bg-white p-3 text-left">
                <span className="flex items-start justify-between gap-2"><span className="font-medium">{i.title}</span><ChevronRight aria-hidden className="size-5 shrink-0 text-ink-soft" /></span>
                <span className="mt-1 block text-[13px] text-ink-soft">{[d.av.label('content_type', i.content_type), i.language, s ? t('cnt.usedOf', { used: s.used, shared: s.shared }) : t('cnt.notShared')].filter(Boolean).join(' · ')}</span>
              </button>
            </li>
          ) })}
        </ul>
        <div className="hidden rounded-lg border border-line bg-white sm:block lg:overflow-clip">
          <table className="w-full table-fixed text-left text-[15px]">
            <thead className="sticky top-[var(--app-header,0px)] z-10 border-b border-line bg-surface-2 text-[14px] text-ink-soft">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">{t('cnt.item')}</th>
                <th scope="col" className="w-32 px-3 py-2 font-medium">{t('cnt.type')}</th>
                <th scope="col" className="w-28 px-3 py-2 font-medium">{t('cnt.language')}</th>
                <th scope="col" className="w-28 px-3 py-2 text-right font-medium">{t('cnt.sharedWith')}</th>
                <th scope="col" className="w-28 px-3 py-2 text-right font-medium">{t('cnt.used')}</th>
                <th scope="col" className="w-32 px-3 py-2 font-medium">{t('cnt.lastShared')}</th>
                <th scope="col" className="w-10"><span className="sr-only">{t('common.view')}</span></th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map(i => { const s = stats.get(i.id); const p = s ? pct(s.used, s.shared) : null; return (
                <tr key={i.id} className="relative border-b border-line last:border-0 hover:bg-paper">
                  <td className="truncate px-4 py-2.5" title={i.title}>
                    <Link to={`/content/${i.id}`} className="font-medium after:absolute after:inset-0">{i.title}</Link>
                    <span className="block truncate text-[13px] text-ink-soft">{[progName(i.program_id), i.version].filter(Boolean).join(' · ') || ' '}</span>
                  </td>
                  <td className="truncate px-3 py-2.5">{d.av.label('content_type', i.content_type)}</td>
                  <td className="truncate px-3 py-2.5">{i.language || '—'}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{s?.shared ?? 0}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{p == null ? '—' : <span className={p < 40 ? 'font-semibold text-alert' : ''}>{p}%</span>}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">{s ? fmtDate(s.last) : <span className="text-ink-soft">{t('cnt.notShared')}</span>}</td>
                  <td className="pr-3"><ChevronRight aria-hidden className="size-5 text-ink-soft" /></td>
                </tr>
              ) })}
            </tbody>
          </table>
        </div>
      </>}
      {pager}
      <RecordPanel open={panel.open === 'new' || !!sel} onClose={() => panel.show(null)} title={sel?.title ?? t('nav.addContent')}>
        {(panel.open === 'new' || sel) && <ItemForm key={panel.open ?? ''} item={sel} data={d} canEdit={canEdit}
          onDone={(id, isNew) => { setMsg(t(isNew ? 'cnt.added' : 'cnt.saved')); panel.show(null); if (isNew) nav(`/content/${id}`) }} onCancel={() => panel.show(null)} />}
      </RecordPanel>
    </div>
  )
}

/** One item: its details, and everyone it was shared with, with whether they got it and used it. */
export function ContentDetail() {
  const { itemId = '' } = useParams()
  const t = useT()
  const d = useContentData()
  const enr = useEnrollments(d.client_id, d.setup.data?.currentYear?.id)
  const { access, isLoading } = useModuleAccess()
  const [editing, setEditing] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [cls, setCls] = useState('')
  const [useF, setUseF] = useState('')
  const item = (d.items.data ?? []).find(i => i.id === itemId)
  const rows = useMemo(() => (d.dels.data ?? []).filter(x => x.content_item_id === itemId), [d.dels.data, itemId])
  const people = useMemo(() => new Map((enr.data ?? []).map(e => [e.person.id, e])), [enr.data])
  const cohorts = d.setup.data?.cohorts ?? []
  const shown = useMemo(() => rows.filter(x => (!cls || x.cohort_id === cls) && (!useF || (useF === 'used' ? !!x.used_on : useF === 'received' ? !!x.received_on && !x.used_on : !x.received_on)))
    .sort((a, b) => b.shared_on.localeCompare(a.shared_on)), [rows, cls, useF])
  const { pageRows, pager, anchor } = usePaged(shown, 'content-dels', [cls, useF])

  if (isLoading || d.loading || enr.isLoading) return <p>{t('common.loading')}</p>
  if (access('content') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  if (!item) return <Notice kind="error">{t('cnt.notFound')}</Notice>
  const canEdit = access('content') === 'editable'
  const name = (x: Delivery) => (x.person_id && people.get(x.person_id)?.person.person_pii?.full_name) || t('common.unnamed')
  const clsName = (id: string | null) => cohorts.find(c => c.id === id)?.name ?? ''
  const received = rows.filter(x => x.received_on).length, used = rows.filter(x => x.used_on).length
  const pageIds = pageRows.map(x => x.id)
  const allOnPage = pageIds.length > 0 && pageIds.every(id => picked.has(id))
  const toggle = (id: string, on: boolean) => setPicked(p => { const n = new Set(p); if (on) n.add(id); else n.delete(id); return n })

  async function mark(field: 'received_on' | 'used_on') {
    const chosen = rows.filter(x => picked.has(x.id))
    // Skip rows already marked, and report them, rather than overwriting an earlier date.
    const todo = chosen.filter(x => !x[field]), skipped = chosen.length - todo.length
    const today = todayIso()
    const changes: Change[] = todo.map(x => ({ table: 'content_delivery', op: 'update', row: { id: x.id, [field]: today, ...(field === 'used_on' && !x.received_on ? { received_on: today } : {}) } }))
    try {
      if (changes.length) await saveRows(changes)
      track('content_marked', { field, n: todo.length })
      setPicked(new Set())
      setMsg(todo.length === 0
        ? { kind: 'info', text: t('cnt.allSkipped', { n: skipped }) }
        : { kind: 'success', text: t(field === 'used_on' ? 'cnt.markedUsed' : 'cnt.markedReceived', { n: todo.length }) + (skipped ? ` ${t('cnt.skipped', { n: skipped })}` : '') })
    } catch (x: any) { setMsg({ kind: 'error', text: t('adm.saveError', { msg: x.message ?? String(x) }) }) }
  }

  return (
    <div className="space-y-4">
      <p><Link to="/content" className="text-forest underline-offset-2 hover:underline">{t('cnt.back')}</Link></p>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold">{item.title}</h1>
          <p className="text-ink-soft">{[d.av.label('content_type', item.content_type), item.language, item.version, item.released_on ? t('cnt.releasedOn', { date: fmtDate(item.released_on) }) : null].filter(Boolean).join(' · ')}</p>
          {item.url && <p className="truncate"><a href={item.url} target="_blank" rel="noreferrer" className="text-forest underline underline-offset-2">{t('cnt.open')}</a></p>}
        </div>
        {canEdit && <Button variant="quiet" onClick={() => setEditing(true)}>{t('cnt.edit')}</Button>}
      </div>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      <dl className="grid grid-cols-3 gap-3 rounded-lg border border-line bg-white p-4 text-center">
        <div><dt className="text-[13px] text-ink-soft">{t('cnt.sharedWith')}</dt><dd className="font-display text-2xl font-extrabold tabular-nums">{rows.length}</dd></div>
        <div><dt className="text-[13px] text-ink-soft">{t('cnt.receivedLabel')}</dt><dd className="font-display text-2xl font-extrabold tabular-nums">{pct(received, rows.length)}%</dd></div>
        <div><dt className="text-[13px] text-ink-soft">{t('cnt.used')}</dt><dd className="font-display text-2xl font-extrabold tabular-nums">{pct(used, rows.length)}%</dd></div>
      </dl>

      {canEdit && <ShareForm item={item} rows={rows} data={d} enr={enr.data ?? []} onDone={text => setMsg({ kind: 'success', text })} onFail={text => setMsg({ kind: 'error', text })} />}

      <section className="space-y-3" aria-labelledby="dels-h">
        <h2 id="dels-h" className="text-lg font-semibold">{t('cnt.sharedWithWhom')}</h2>
        <div className="grid gap-3 rounded-lg border border-line bg-white p-3 sm:grid-cols-2">
          <Field label={t('f.class')}><Lookup label={t('f.class')} value={cls} allLabel={t('cnt.allClasses')} options={[...new Set(rows.map(x => x.cohort_id).filter(Boolean) as string[])].map(id => ({ value: id, label: clsName(id) }))} onChange={v => { setCls(v); setPicked(new Set()) }} /></Field>
          <Field label={t('cnt.progress')}><Select value={useF} placeholder={t('cnt.anyProgress')} options={['not_received', 'received', 'used'].map(v => ({ value: v, label: t(`cnt.p.${v}`) }))} onChange={e => { setUseF(e.target.value); setPicked(new Set()) }} /></Field>
        </div>
        {(cls || useF) && <p className="text-[13px] text-ink-soft">{t('cnt.selectionCleared')}</p>}
        <FilterSummary shown={shown.length} total={rows.length} onReset={() => { setCls(''); setUseF(''); setPicked(new Set()) }} chips={[
          ...(cls ? [{ label: `${t('f.class')}: ${clsName(cls)}`, onRemove: () => setCls('') }] : []),
          ...(useF ? [{ label: `${t('cnt.progress')}: ${t(`cnt.p.${useF}`)}`, onRemove: () => setUseF('') }] : []),
        ]} />
        {anchor}
        {canEdit && picked.size > 0 && (
          <div className="sticky top-[calc(var(--app-header,0px)+8px)] z-20 flex flex-wrap items-center gap-3 rounded-lg border border-forest bg-accent p-3" role="region" aria-label={t('cnt.bulkBar')}>
            <span className="font-medium">{t('cnt.selected', { n: picked.size })}</span>
            <Button variant="quiet" onClick={() => mark('received_on')}>{t('cnt.markReceived')}</Button>
            <Button onClick={() => mark('used_on')}>{t('cnt.markUsed')}</Button>
            <Button variant="link" onClick={() => setPicked(new Set())}>{t('cnt.clearSelection')}</Button>
          </div>
        )}
        {shown.length === 0 ? <Notice>{rows.length ? t('cnt.noDelMatch') : t('cnt.noDels')}</Notice> : (
          <div className="rounded-lg border border-line bg-white">
            {canEdit && (
              <div className="flex flex-wrap items-center gap-3 border-b border-line bg-surface-2 px-4 py-2 text-[14px]">
                <label className="inline-flex min-h-11 items-center gap-2"><Checkbox checked={allOnPage} onChange={e => setPicked(p => { const n = new Set(p); pageIds.forEach(id => e.target.checked ? n.add(id) : n.delete(id)); return n })} />{t('cnt.selectPage', { n: pageIds.length })}</label>
                {shown.length > pageIds.length && <Button variant="link" onClick={() => setPicked(new Set(shown.map(x => x.id)))}>{t('cnt.selectAll', { n: shown.length })}</Button>}
              </div>
            )}
            <ul className="divide-y divide-line">
              {pageRows.map(x => (
                <li key={x.id} className="flex items-center gap-3 px-4 py-2">
                  {canEdit && <Checkbox aria-label={t('cnt.pick', { name: name(x) })} checked={picked.has(x.id)} onChange={e => toggle(x.id, e.target.checked)} />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{name(x)}</p>
                    <p className="truncate text-[13px] text-ink-soft">{[clsName(x.cohort_id), d.av.label('channel', x.channel), t('cnt.sharedOn', { date: fmtDate(x.shared_on) })].filter(Boolean).join(' · ')}</p>
                  </div>
                  <span className="whitespace-nowrap text-[14px]">{x.used_on ? <span className="font-medium text-ok">✓ {t('cnt.p.used')}</span> : x.received_on ? t('cnt.p.received') : <span className="text-ink-soft">{t('cnt.p.not_received')}</span>}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {pager}
      </section>
      <AuditInfo row={item} />
      <RecordPanel open={editing} onClose={() => setEditing(false)} title={item.title}>
        {editing && <ItemForm startEditing item={item} data={d} canEdit={canEdit} onDone={() => { setEditing(false); setMsg({ kind: 'success', text: t('cnt.saved') }) }} onCancel={() => setEditing(false)} />}
      </RecordPanel>
    </div>
  )
}

/** Share with a whole class (one row per enrolled child, so use can be tracked per child) or with one person. */
function ShareForm({ item, rows, data: d, enr, onDone, onFail }: { item: Item; rows: Delivery[]; data: ReturnType<typeof useContentData>; enr: NonNullable<ReturnType<typeof useEnrollments>['data']>; onDone: (m: string) => void; onFail: (m: string) => void }) {
  const t = useT()
  const [to, setTo] = useState<'class' | 'person'>('class')
  const [cls, setCls] = useState('')
  const [person, setPerson] = useState('')
  const [channel, setChannel] = useState('whatsapp')
  const [on, setOn] = useState(todayIso())
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const cohorts = d.setup.data?.cohorts ?? []
  const already = new Set(rows.map(x => x.person_id))
  const active = enr.filter(e => e.status === 'active')
  const targets = to === 'class' ? active.filter(e => e.cohort_id === cls) : active.filter(e => e.person.id === person)
  const fresh = targets.filter(e => !already.has(e.person.id))
  async function share() {
    if (to === 'class' && !cls) { setErr(t('cnt.v.class')); return }
    if (to === 'person' && !person) { setErr(t('cnt.v.person')); return }
    if (!on || on > todayIso()) { setErr(t('v.notFuture')); return }
    if (!fresh.length) { setErr(t('cnt.v.allShared')); return }
    setBusy(true); setErr(null)
    try {
      await saveRows(fresh.map(e => ({ table: 'content_delivery', op: 'insert', row: { id: uuid(), client_id: d.client_id, source_system: 'app', content_item_id: item.id, person_id: e.person.id, cohort_id: e.cohort_id, site_id: e.person.site_id, channel, shared_on: on } })))
      track('content_shared', { n: fresh.length, to })
      onDone(t('cnt.shared', { n: fresh.length }) + (targets.length > fresh.length ? ` ${t('cnt.skippedShared', { n: targets.length - fresh.length })}` : ''))
      setCls(''); setPerson('')
    } catch (x: any) { onFail(t('adm.saveError', { msg: x.message ?? String(x) })) } finally { setBusy(false) }
  }
  return (
    <section className="space-y-3 rounded-lg border border-line bg-white p-4" aria-labelledby="share-h">
      <h2 id="share-h" className="text-lg font-semibold">{t('cnt.share')}</h2>
      {err && <Notice kind="error">{err}</Notice>}
      <fieldset disabled={busy} className="space-y-3">
        <Segmented name="share-to" label={t('cnt.shareTo')} value={to} onChange={v => { setTo(v as 'class' | 'person'); setErr(null) }} options={[{ value: 'class', label: t('cnt.wholeClass') }, { value: 'person', label: t('cnt.onePerson') }]} />
        <div className="grid gap-3 sm:grid-cols-3">
          {to === 'class'
            ? <Field label={t('f.class')} required><Lookup label={t('f.class')} value={cls} placeholder={t('common.choose')} options={cohorts.map(c => ({ value: c.id, label: c.name }))} onChange={v => { setCls(v); setErr(null) }} /></Field>
            : <Field label={t('vis.person')} required><Lookup label={t('vis.person')} value={person} placeholder={t('common.choose')} options={active.map(e => ({ value: e.person.id, label: e.person.person_pii?.full_name ?? t('common.unnamed') }))} onChange={v => { setPerson(v); setErr(null) }} /></Field>}
          <Field label={t('cnt.channel')}><Select value={channel} options={d.av.options('channel')} onChange={e => setChannel(e.target.value)} /></Field>
          <Field label={t('cnt.sharedOnLabel')}><Input type="date" max={todayIso()} value={on} onChange={e => setOn(e.target.value)} /></Field>
        </div>
        {(cls || person) && <p className="text-[14px] text-ink-soft">{t('cnt.willShare', { n: fresh.length })}{targets.length > fresh.length ? ` ${t('cnt.skippedShared', { n: targets.length - fresh.length })}` : ''}</p>}
        <Button onClick={share} disabled={busy}>{busy ? t('common.saving') : t('cnt.shareButton')}</Button>
      </fieldset>
    </section>
  )
}

type IForm = { title: string; content_type: string; language: string; program_id: string; subject_id: string; version: string; released_on: string; url: string }

function ItemForm({ item, data: d, canEdit, onDone, onCancel, startEditing }: { item: Item | null; data: ReturnType<typeof useContentData>; canEdit: boolean; startEditing?: boolean; onDone: (id: string, isNew: boolean) => void; onCancel: () => void }) {
  const t = useT()
  const rm = useReadMode(!item || !!startEditing)
  const editable = canEdit && rm.editing
  const start: IForm = { title: item?.title ?? '', content_type: item?.content_type ?? '', language: item?.language ?? '', program_id: item?.program_id ?? '', subject_id: item?.subject_id ?? '', version: item?.version ?? '', released_on: item?.released_on ?? '', url: item?.url ?? '' }
  const [f, setF] = useState(start)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const { allow } = useUnsavedChanges(editable && JSON.stringify(f) !== JSON.stringify(start))
  const check = (k: keyof IForm, v: IForm) => {
    if (k === 'title') return v.title.trim() ? '' : 'cnt.v.title'
    if (k === 'content_type') return v.content_type ? '' : 'cnt.v.type'
    if (k === 'url') return !v.url || /^https:\/\/\S+$/.test(v.url.trim()) ? '' : 'cnt.v.url'
    if (k === 'released_on') return v.released_on && v.released_on > todayIso() ? 'v.notFuture' : ''
    return ''
  }
  const blur = (k: keyof IForm) => () => setErrors(e => ({ ...e, [k]: check(k, f) }))
  const set = (k: keyof IForm) => (v: string) => { const n = { ...f, [k]: v }; setF(n); if (errors[k]) setErrors(e => ({ ...e, [k]: check(k, n) })) }
  const e = (k: string) => errors[k] ? t(errors[k]) : undefined
  async function save() {
    const errs = Object.fromEntries((['title', 'content_type', 'url', 'released_on'] as const).map(k => [k, check(k, f)]).filter(([, v]) => v))
    setErrors(errs); if (Object.keys(errs).length) return
    setBusy(true); setErr(null)
    const id = item?.id ?? uuid()
    const row = { title: f.title.trim(), content_type: f.content_type, language: f.language || null, program_id: f.program_id || null, subject_id: f.subject_id || null, version: f.version.trim() || null, released_on: f.released_on || null, url: f.url.trim() || null }
    try {
      allow()
      await saveRows([item ? { table: 'content_item', op: 'update', row: { id, ...row } } : { table: 'content_item', op: 'insert', row: { id, client_id: d.client_id, source_system: 'app', ...row } }])
      track(item ? 'content_updated' : 'content_added', { type: f.content_type })
      onDone(id, !item)
    } catch (x: any) { allow(false); setErr(t('adm.saveError', { msg: x.message ?? String(x) })) } finally { setBusy(false) }
  }
  return (
    <div ref={rm.root} data-readmode={!editable ? '' : undefined} className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3"><h2 className="text-xl font-bold">{item ? (rm.editing ? t('cnt.edit') : t('read.details')) : t('nav.addContent')}</h2><EditButton show={canEdit && !rm.editing} onEdit={rm.edit} /></div>
      {err && <Notice kind="error">{err}</Notice>}
      <fieldset disabled={!editable || busy} className="space-y-4 rounded-lg border border-line bg-white p-4">
        <legend className="sr-only">{t('cnt.item')}</legend>
        <Field label={t('cnt.titleLabel')} required error={e('title')}><Input aria-invalid={!!e('title')} value={f.title} onChange={ev => set('title')(ev.target.value)} onBlur={blur('title')} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('cnt.type')} required error={e('content_type')}><Select aria-invalid={!!e('content_type')} value={f.content_type} placeholder={t('common.choose')} options={d.av.options('content_type')} onChange={ev => set('content_type')(ev.target.value)} onBlur={blur('content_type')} /></Field>
          <Field label={t('cnt.language')}><Select value={f.language} placeholder={t('common.choose')} options={LANGS.map(l => ({ value: l, label: l }))} onChange={ev => set('language')(ev.target.value)} /></Field>
          <Field label={t('cnt.program')}><Select value={f.program_id} placeholder={t('cnt.anyProgram')} options={(d.setup.data?.programs ?? []).map(p => ({ value: p.id, label: p.name }))} onChange={ev => set('program_id')(ev.target.value)} /></Field>
          <Field label={t('cnt.subject')}><Select value={f.subject_id} placeholder={t('stf.allSubjects')} options={(d.subjects.data ?? []).map(s => ({ value: s.id, label: s.name }))} onChange={ev => set('subject_id')(ev.target.value)} /></Field>
          <Field label={t('cnt.version')} hint={t('cnt.versionHint')}><Input value={f.version} onChange={ev => set('version')(ev.target.value)} /></Field>
          <Field label={t('cnt.released')} error={e('released_on')}><Input type="date" max={todayIso()} aria-invalid={!!e('released_on')} value={f.released_on} onChange={ev => set('released_on')(ev.target.value)} onBlur={blur('released_on')} /></Field>
        </div>
        <Field label={t('cnt.link')} hint={t('cnt.linkHint')} error={e('url')}><Input type="url" inputMode="url" aria-invalid={!!e('url')} value={f.url} onChange={ev => set('url')(ev.target.value)} onBlur={blur('url')} /></Field>
      </fieldset>
      {item && <AuditInfo row={item} />}
      {editable && <div className="flex gap-3"><Button onClick={save} disabled={busy}>{busy ? t('common.saving') : item ? t('stf.saveChanges') : t('cnt.save')}</Button><Button variant="quiet" onClick={item && !startEditing ? () => { setF(start); setErrors({}); setErr(null); rm.view() } : onCancel}>{t('common.cancel')}</Button></div>}
    </div>
  )
}

