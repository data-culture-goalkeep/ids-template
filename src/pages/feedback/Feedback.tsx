import { useMemo, useState } from 'react'
import { EditButton, useReadMode } from '../../components/ReadMode'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useSession } from '../../lib/session'
import { fmtDate, useAllowedValues, useEnrollments, useSetup } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { saveRows, todayIso, useRows, uuid } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { useUnsavedChanges } from '../../lib/unsaved'
import { useSetting } from '../../lib/settings'
import { track } from '../../lib/analytics'
import { Badge, Button, Field, Input, Notice, SearchInput, Segmented, Select, Textarea } from '../../components/ui'
import { Lookup } from '../../components/Lookup'
import { FilterSummary, usePaged } from '../../components/ListTools'
import { RecordPanel, useRecordPanel } from '../../components/RecordPanel'
import { AuditInfo } from '../../components/AuditInfo'

export type FeedbackRow = {
  id: string; feedback_type: string; person_id: string | null; site_id: string | null; submitted_at: string; rating: number | null
  details: string | null; priority: string | null; status: string; resolved_on: string | null; attributes: { resolution?: string; channel?: string } | null
  created_at?: string | null; created_by?: string | null; updated_at?: string | null; last_updated_by?: string | null
}

const OPEN = ['open', 'in_progress']
const ageDays = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 86400000))

function useFeedbackData() {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const setup = useSetup(client_id)
  const av = useAllowedValues(['feedback_type', 'feedback_status', 'priority', 'channel'], lang)
  const rows = useRows<FeedbackRow>('feedback', { client_id }, { enabled: !!client_id })
  const enr = useEnrollments(client_id, setup.data?.currentYear?.id)
  const people = useMemo(() => new Map((enr.data ?? []).map(e => [e.person.id, e])), [enr.data])
  return { client_id, setup, av, rows, enr, people, loading: setup.isLoading || av.isLoading || rows.isLoading || enr.isLoading }
}

/** Complaints, suggestions and survey answers: what is still open, how urgent, and how long it has waited. */
export function FeedbackList() {
  const t = useT()
  const nav = useNavigate()
  const d = useFeedbackData()
  const { access, isLoading } = useModuleAccess()
  const panel = useRecordPanel()
  const [q, setQ] = useState('')
  const [type, setType] = useState('')
  const [status, setStatus] = useState('not_closed')
  const [priority, setPriority] = useState('')
  const [site, setSite] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const overdueDays = Number(useSetting('feedback.overdue_days', 14)) || 14
  const sites = d.setup.data?.sites ?? []
  const siteName = (id: string | null) => sites.find(s => s.id === id)?.name ?? ''
  const from = (r: FeedbackRow) => (r.person_id && d.people.get(r.person_id)?.person.person_pii?.full_name) || t('fb.anonymous')
  const all = d.rows.data ?? []
  const needle = q.trim().toLowerCase()
  const shown = useMemo(() => all.filter(r => (status === 'not_closed' ? OPEN.includes(r.status) : !status || r.status === status)
    && (!type || r.feedback_type === type) && (!priority || r.priority === priority) && (!site || r.site_id === site)
    && (!needle || [from(r), r.details, siteName(r.site_id)].some(x => x?.toLowerCase().includes(needle))))
    // Most urgent first: high priority, then the longest waiting.
    .sort((a, b) => (OPEN.includes(b.status) ? 1 : 0) - (OPEN.includes(a.status) ? 1 : 0) || (b.priority === 'high' ? 1 : 0) - (a.priority === 'high' ? 1 : 0) || a.submitted_at.localeCompare(b.submitted_at)),
    [all, status, type, priority, site, needle]) // eslint-disable-line
  const { pageRows, pager, anchor } = usePaged(shown, 'feedback', [q, type, status, priority, site])

  if (isLoading || d.loading) return <p>{t('common.loading')}</p>
  if (d.rows.error) return <Notice kind="error">{t('adm.loadError', { msg: d.rows.error.message })}</Notice>
  if (access('feedback') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  const canEdit = access('feedback') === 'editable'
  const open = all.filter(r => OPEN.includes(r.status))
  const high = open.filter(r => r.priority === 'high').length
  const oldest = open.reduce<string | null>((m, r) => !m || r.submitted_at < m ? r.submitted_at : m, null)
  const sel = panel.open && panel.open !== 'new' ? all.find(r => r.id === panel.open) : null
  const statusLabel = status === 'not_closed' ? t('fb.notClosed') : d.av.label('feedback_status', status)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('fb.title')}</h1>
          <p className="text-ink-soft">{t('fb.sub', { open: open.length })}{high > 0 && <span className="font-medium text-alert"> · {t('fb.high', { n: high })}</span>}{oldest && <> · <span className={ageDays(oldest) > overdueDays ? 'font-medium text-alert' : ''}>{t('fb.oldest', { n: ageDays(oldest) })}</span></>}</p>
        </div>
        {canEdit && <Button onClick={() => window.matchMedia('(min-width: 1024px)').matches ? panel.show('new') : nav('/feedback/new')}>{t('nav.addFeedback')}</Button>}
      </div>
      {msg && <Notice kind="success">{msg}</Notice>}

      <div className="grid gap-3 rounded-lg border border-line bg-white p-3 sm:grid-cols-2 lg:grid-cols-5">
        <Field label={t('cas.search')}><SearchInput placeholder={t('fb.searchPlaceholder')} value={q} onChange={e => setQ(e.target.value)} /></Field>
        <Field label={t('f.status')}><Select value={status} placeholder={t('fb.anyStatus')} options={[{ value: 'not_closed', label: t('fb.notClosed') }, ...d.av.options('feedback_status')]} onChange={e => setStatus(e.target.value)} /></Field>
        <Field label={t('fb.type')}><Select value={type} placeholder={t('fb.anyType')} options={d.av.options('feedback_type')} onChange={e => setType(e.target.value)} /></Field>
        <Field label={t('fb.priority')}><Select value={priority} placeholder={t('fb.anyPriority')} options={d.av.options('priority')} onChange={e => setPriority(e.target.value)} /></Field>
        <Field label={t('f.site')}><Lookup label={t('f.site')} value={site} allLabel={t('list.allSchools')} options={sites.map(s => ({ value: s.id, label: s.name }))} onChange={setSite} /></Field>
      </div>
      <FilterSummary shown={shown.length} total={all.length} onReset={() => { setQ(''); setType(''); setStatus(''); setPriority(''); setSite('') }} chips={[
        ...(needle ? [{ label: `${t('cas.search')}: ${q.trim()}`, onRemove: () => setQ('') }] : []),
        ...(status ? [{ label: `${t('f.status')}: ${statusLabel}`, onRemove: () => setStatus('') }] : []),
        ...(type ? [{ label: `${t('fb.type')}: ${d.av.label('feedback_type', type)}`, onRemove: () => setType('') }] : []),
        ...(priority ? [{ label: `${t('fb.priority')}: ${d.av.label('priority', priority)}`, onRemove: () => setPriority('') }] : []),
        ...(site ? [{ label: `${t('f.site')}: ${siteName(site)}`, onRemove: () => setSite('') }] : []),
      ]} />
      {anchor}

      {shown.length === 0 ? <Notice>{all.length ? t('fb.noneMatch') : t('fb.none')}</Notice> : <>
        <ul className="space-y-2 sm:hidden">
          {pageRows.map(r => (
            <li key={r.id}>
              <button type="button" onClick={() => nav(`/feedback/${r.id}`)} className="block w-full rounded-lg border border-line bg-white p-3 text-left">
                <span className="flex items-start justify-between gap-2">
                  <span className="font-medium">{d.av.label('feedback_type', r.feedback_type)}</span>
                  <span className="flex items-center gap-2"><Badge value={r.status} label={d.av.label('feedback_status', r.status)} /><ChevronRight aria-hidden className="size-5 text-ink-soft" /></span>
                </span>
                <span className="mt-1 block truncate text-[14px]">{r.details}</span>
                <span className="mt-1 block text-[13px] text-ink-soft">{[from(r), siteName(r.site_id), fmtDate(r.submitted_at.slice(0, 10)), r.priority === 'high' ? t('fb.highShort') : null].filter(Boolean).join(' · ')}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="hidden rounded-lg border border-line bg-white sm:block lg:overflow-clip">
          <table className="w-full table-fixed text-left text-[15px]">
            <thead className="sticky top-[var(--app-header,0px)] z-10 border-b border-line bg-surface-2 text-[14px] text-ink-soft">
              <tr>
                <th scope="col" className="w-32 px-4 py-2 font-medium">{t('fb.received')}</th>
                <th scope="col" className="w-36 px-3 py-2 font-medium">{t('fb.type')}</th>
                <th scope="col" className="px-3 py-2 font-medium">{t('fb.details')}</th>
                <th scope="col" className="w-44 px-3 py-2 font-medium">{t('fb.from')}</th>
                <th scope="col" className="w-24 px-3 py-2 font-medium">{t('fb.priority')}</th>
                <th scope="col" className="w-32 px-3 py-2 font-medium">{t('f.status')}</th>
                <th scope="col" className="w-10"><span className="sr-only">{t('common.view')}</span></th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map(r => {
                const age = OPEN.includes(r.status) ? ageDays(r.submitted_at) : null
                return (
                  <tr key={r.id} className={`relative border-b border-line last:border-0 hover:bg-paper ${panel.open === r.id ? 'bg-accent' : ''}`}>
                    <td className="whitespace-nowrap px-4 py-2.5 tabular-nums">
                      <Link to={`/feedback/${r.id}`} onClick={panel.openOnWide(r.id)} className="after:absolute after:inset-0">{fmtDate(r.submitted_at.slice(0, 10))}</Link>
                      {age != null && <span className={`block text-[13px] ${age > overdueDays ? 'font-medium text-alert' : 'text-ink-soft'}`}>{t('fb.waiting', { n: age })}</span>}
                    </td>
                    <td className="truncate px-3 py-2.5">{d.av.label('feedback_type', r.feedback_type)}{r.rating != null && <span className="block text-[13px] text-ink-soft">{t('fb.ratingOf', { n: r.rating })}</span>}</td>
                    <td className="truncate px-3 py-2.5" title={r.details ?? ''}>{r.details || '—'}</td>
                    <td className="truncate px-3 py-2.5">{from(r)}<span className="block truncate text-[13px] text-ink-soft">{siteName(r.site_id)}</span></td>
                    <td className="px-3 py-2.5">{r.priority ? <span className={r.priority === 'high' ? 'font-semibold text-alert' : ''}>{d.av.label('priority', r.priority)}</span> : '—'}</td>
                    <td className="px-3 py-2.5"><Badge value={r.status} label={d.av.label('feedback_status', r.status)} /></td>
                    <td className="pr-3"><ChevronRight aria-hidden className="size-5 text-ink-soft" /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </>}
      {pager}

      <RecordPanel open={!!panel.open} onClose={() => panel.show(null)} title={sel ? d.av.label('feedback_type', sel.feedback_type) : t('nav.addFeedback')}>
        {panel.open && (panel.open === 'new' || sel) && (
          <FeedbackForm key={panel.open} row={sel ?? null} data={d} canEdit={canEdit}
            onDone={isNew => { setMsg(t(isNew ? 'fb.added' : 'fb.saved')); panel.show(null) }} onCancel={() => panel.show(null)} />
        )}
      </RecordPanel>
    </div>
  )
}

export function FeedbackPage({ id }: { id?: string }) {
  const t = useT()
  const nav = useNavigate()
  const d = useFeedbackData()
  const { access, isLoading } = useModuleAccess()
  if (isLoading || d.loading) return <p>{t('common.loading')}</p>
  if (access('feedback') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  const row = id ? (d.rows.data ?? []).find(r => r.id === id) : null
  if (id && !row) return <Notice kind="error">{t('fb.notFound')}</Notice>
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <p><Link to="/feedback" className="text-forest underline-offset-2 hover:underline">{t('fb.back')}</Link></p>
      <FeedbackForm row={row ?? null} data={d} canEdit={access('feedback') === 'editable'} onDone={() => nav('/feedback')} onCancel={() => nav('/feedback')} />
    </div>
  )
}

type Form = { feedback_type: string; received: string; person_id: string; site_id: string; channel: string; details: string; rating: string; priority: string; status: string; resolved_on: string; resolution: string }

function FeedbackForm({ row, data: d, canEdit, onDone, onCancel }: { row: FeedbackRow | null; data: ReturnType<typeof useFeedbackData>; canEdit: boolean; onDone: (isNew: boolean) => void; onCancel: () => void }) {
  const t = useT()
  const rm = useReadMode(!row)
  const editable = canEdit && rm.editing
  const start: Form = {
    feedback_type: row?.feedback_type ?? 'complaint', received: row?.submitted_at.slice(0, 10) ?? todayIso(), person_id: row?.person_id ?? '', site_id: row?.site_id ?? '',
    channel: row?.attributes?.channel ?? '', details: row?.details ?? '', rating: row?.rating != null ? String(row.rating) : '', priority: row?.priority ?? 'medium',
    status: row?.status ?? 'open', resolved_on: row?.resolved_on ?? '', resolution: row?.attributes?.resolution ?? '',
  }
  const [f, setF] = useState(start)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const { allow } = useUnsavedChanges(editable && JSON.stringify(f) !== JSON.stringify(start))
  const survey = f.feedback_type === 'survey_response'
  const closing = !OPEN.includes(f.status)
  const check = (k: keyof Form, v: Form): string => {
    if (k === 'received') return !v.received ? 'v.date' : v.received > todayIso() ? 'v.notFuture' : ''
    if (k === 'details') return v.details.trim() ? '' : 'fb.v.details'
    if (k === 'rating') return v.feedback_type === 'survey_response' && !v.rating ? 'fb.v.rating' : ''
    if (k === 'resolved_on') return OPEN.includes(v.status) ? '' : !v.resolved_on ? 'v.date' : v.resolved_on < v.received ? 'fb.v.beforeReceived' : v.resolved_on > todayIso() ? 'v.notFuture' : ''
    if (k === 'resolution') return !OPEN.includes(v.status) && v.feedback_type === 'complaint' && !v.resolution.trim() ? 'fb.v.resolution' : ''
    return ''
  }
  const blur = (k: keyof Form) => () => setErrors(e => ({ ...e, [k]: check(k, f) }))
  const set = (k: keyof Form) => (v: string) => {
    const n = { ...f, [k]: v }
    if (k === 'person_id' && v) n.site_id = d.people.get(v)?.person.site_id ?? n.site_id
    if (k === 'status' && !OPEN.includes(v) && !n.resolved_on) n.resolved_on = todayIso()
    setF(n); if (errors[k]) setErrors(e => ({ ...e, [k]: check(k, n) }))
  }
  const e = (k: string) => errors[k] ? t(errors[k]) : undefined
  const keys: (keyof Form)[] = ['received', 'details', 'rating', 'resolved_on', 'resolution']

  async function save() {
    const errs = Object.fromEntries(keys.map(k => [k, check(k, f)]).filter(([, v]) => v))
    setErrors(errs)
    if (Object.keys(errs).length) { document.querySelector<HTMLElement>('[data-fb-form] [aria-invalid=true]')?.focus(); return }
    setBusy(true); setErr(null)
    const r = {
      feedback_type: f.feedback_type, submitted_at: `${f.received}T00:00:00+05:30`, person_id: f.person_id || null, site_id: f.site_id || null,
      details: f.details.trim(), rating: survey && f.rating ? Number(f.rating) : null, priority: survey ? null : f.priority,
      status: f.status, resolved_on: closing ? f.resolved_on : null,
      attributes: { ...(row?.attributes ?? {}), channel: f.channel || undefined, resolution: closing && f.resolution.trim() ? f.resolution.trim() : undefined },
    }
    try {
      allow()
      await saveRows([row ? { table: 'feedback', op: 'update', row: { id: row.id, ...r } }
        : { table: 'feedback', op: 'insert', row: { id: uuid(), client_id: d.client_id, source_system: 'app', ...r } }])
      track(row ? 'feedback_updated' : 'feedback_added', { type: f.feedback_type, status: f.status })
      onDone(!row)
    } catch (x: any) { allow(false); setErr(t('adm.saveError', { msg: x.message ?? String(x) })) } finally { setBusy(false) }
  }

  return (
    <div ref={rm.root} data-readmode={!editable ? '' : undefined} className="space-y-4" data-fb-form>
      <div className="flex flex-wrap items-start justify-between gap-3"><h2 className="text-xl font-bold">{row ? d.av.label('feedback_type', row.feedback_type) : t('nav.addFeedback')}</h2><EditButton show={canEdit && !rm.editing} onEdit={rm.edit} /></div>
      {err && <Notice kind="error">{err}</Notice>}
      <fieldset disabled={!editable || busy} className="space-y-4 rounded-lg border border-line bg-white p-4">
        <legend className="sr-only">{t('fb.whatSaid')}</legend>
        <Segmented name="fb-type" label={t('fb.type')} value={f.feedback_type} onChange={set('feedback_type')} options={d.av.options('feedback_type')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('fb.received')} required error={e('received')}>
            <Input type="date" max={todayIso()} aria-invalid={!!e('received')} value={f.received} onChange={ev => set('received')(ev.target.value)} onBlur={blur('received')} />
          </Field>
          <Field label={t('fb.channel')}><Select value={f.channel} placeholder={t('fb.anyChannel')} options={d.av.options('channel')} onChange={ev => set('channel')(ev.target.value)} /></Field>
        </div>
        <Field label={t('fb.from')} hint={t('fb.fromHint')}>
          <Lookup label={t('fb.from')} value={f.person_id} allLabel={t('fb.anonymous')}
            options={(d.enr.data ?? []).map(x => ({ value: x.person.id, label: `${x.person.person_pii?.full_name ?? t('common.unnamed')}${x.person.external_id ? ` (${x.person.external_id})` : ''}` }))} onChange={set('person_id')} />
        </Field>
        <Field label={t('f.site')}><Lookup label={t('f.site')} value={f.site_id} allLabel={t('fb.noSite')} options={(d.setup.data?.sites ?? []).map(s => ({ value: s.id, label: s.name }))} onChange={set('site_id')} /></Field>
        <Field label={t('fb.details')} required error={e('details')} hint={t('fb.detailsHint')}>
          <Textarea aria-invalid={!!e('details')} value={f.details} onChange={ev => set('details')(ev.target.value)} onBlur={blur('details')} />
        </Field>
        {survey ? (
          <div>
            <Segmented name="fb-rating" label={t('fb.rating')} value={f.rating || null} onChange={set('rating')} options={['1', '2', '3', '4', '5'].map(n => ({ value: n, label: n }))} />
            <p className="mt-1 text-[13px] text-ink-soft">{t('fb.ratingHint')}</p>
            {e('rating') && <p role="alert" className="mt-1 text-[13px] text-alert">{e('rating')}</p>}
          </div>
        ) : (
          <div>
            <Segmented name="fb-priority" label={t('fb.priority')} value={f.priority} onChange={set('priority')} options={d.av.options('priority')} />
            <p className="mt-1 text-[13px] text-ink-soft">{t('fb.priorityHint')}</p>
          </div>
        )}
      </fieldset>
      <fieldset disabled={!editable || busy} className="space-y-4 rounded-lg border border-line bg-white p-4">
        <legend className="sr-only">{t('fb.followThrough')}</legend>
        <h3 className="text-base font-semibold">{t('fb.followThrough')}</h3>
        <Segmented name="fb-status" label={t('f.status')} value={f.status} onChange={set('status')} options={d.av.options('feedback_status')} />
        {closing && <>
          <Field label={t('fb.resolvedOn')} required error={e('resolved_on')}>
            <Input type="date" max={todayIso()} aria-invalid={!!e('resolved_on')} value={f.resolved_on} onChange={ev => set('resolved_on')(ev.target.value)} onBlur={blur('resolved_on')} />
          </Field>
          <Field label={t('fb.resolution')} required={f.feedback_type === 'complaint'} error={e('resolution')} hint={t('fb.resolutionHint')}>
            <Textarea aria-invalid={!!e('resolution')} value={f.resolution} onChange={ev => set('resolution')(ev.target.value)} onBlur={blur('resolution')} />
          </Field>
        </>}
      </fieldset>
      {row && <AuditInfo row={row} />}
      {editable && (
        <div className="sticky bottom-0 -mx-1 flex gap-3 bg-paper/95 px-1 py-3 backdrop-blur">
          <Button onClick={save} disabled={busy}>{busy ? t('common.saving') : row ? t('stf.saveChanges') : t('fb.save')}</Button>
          <Button variant="quiet" onClick={row ? () => { setF(start); setErrors({}); setErr(null); rm.view() } : onCancel}>{t('common.cancel')}</Button>
        </div>
      )}
    </div>
  )
}
