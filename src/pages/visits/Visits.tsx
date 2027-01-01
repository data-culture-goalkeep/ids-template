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
import { useStaff } from '../../lib/staff'
import { useSetting } from '../../lib/settings'
import { useUnsavedChanges } from '../../lib/unsaved'
import { track } from '../../lib/analytics'
import { Button, Field, Input, Notice, SearchInput, Select, Textarea } from '../../components/ui'
import { Lookup } from '../../components/Lookup'
import { FilterSummary, usePaged } from '../../components/ListTools'
import { RecordPanel, useRecordPanel } from '../../components/RecordPanel'
import { AuditInfo } from '../../components/AuditInfo'

export type Visit = {
  id: string; interaction_type: string; occurred_on: string; person_id: string | null; site_id: string | null; staff_id: string | null
  program_id: string | null; topics: string | null; notes: string | null; actions: string | null; headcount: number | null
  created_at?: string | null; created_by?: string | null; updated_at?: string | null; last_updated_by?: string | null
}

/** Types about one person (a home visit, a call): the form asks who. Group types ask how many came. The rest are about a place. */
export const PERSON_TYPES = ['home_visit', 'counselling', 'helpline_call', 'message_thread']
export const GROUP_TYPES = ['meeting', 'focus_group', 'review_meeting']
const PERIODS = ['30', '90', '365', 'all'] as const
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10) }

function useVisitData() {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const setup = useSetup(client_id)
  const av = useAllowedValues(['interaction_type'], lang)
  const visits = useRows<Visit>('interaction', { client_id }, { enabled: !!client_id })
  const enr = useEnrollments(client_id, setup.data?.currentYear?.id)
  const staff = useStaff(client_id)
  const users = useRows<{ id: string; person_id: string | null }>('app_user', { client_id }, { enabled: !!client_id })
  const me = users.data?.find(u => u.id === appUser?.id)?.person_id ?? ''
  const people = useMemo(() => new Map((enr.data ?? []).map(e => [e.person.id, e])), [enr.data])
  const loading = setup.isLoading || av.isLoading || visits.isLoading || enr.isLoading || staff.isLoading
  return { client_id, setup, av, visits, enr, staff, me, people, loading }
}

/** Every visit, meeting and call: who was seen, by whom, and which schools have gone longest without a visit. */
export function VisitList() {
  const t = useT()
  const nav = useNavigate()
  const d = useVisitData()
  const { access, isLoading } = useModuleAccess()
  const panel = useRecordPanel()
  const [q, setQ] = useState('')
  const [type, setType] = useState('')
  const [site, setSite] = useState('')
  const [staffF, setStaffF] = useState('')
  const [period, setPeriod] = useState<(typeof PERIODS)[number]>('90')
  const [msg, setMsg] = useState<string | null>(null)
  const staleDays = Number(useSetting('visits.stale_days', 30)) || 30
  const sites = d.setup.data?.sites ?? []
  const siteName = (id: string | null) => sites.find(s => s.id === id)?.name ?? ''
  const staffName = (id: string | null) => (d.staff.data ?? []).find(s => s.person.id === id)?.name ?? ''
  const personName = (id: string | null) => (id && d.people.get(id)?.person.person_pii?.full_name) || ''
  const who = (v: Visit) => personName(v.person_id) || siteName(v.site_id) || '—'
  const all = d.visits.data ?? []
  const needle = q.trim().toLowerCase()
  const from = period === 'all' ? '' : daysAgo(Number(period))
  const shown = useMemo(() => all.filter(v => (!from || v.occurred_on >= from) && (!type || v.interaction_type === type) && (!site || v.site_id === site)
    && (!staffF || v.staff_id === staffF) && (!needle || [who(v), v.topics, v.notes].some(x => x?.toLowerCase().includes(needle))))
    .sort((a, b) => b.occurred_on.localeCompare(a.occurred_on)), [all, from, type, site, staffF, needle]) // eslint-disable-line
  const { pageRows, pager, anchor } = usePaged(shown, 'visits', [q, type, site, staffF, period])

  if (isLoading || d.loading) return <p>{t('common.loading')}</p>
  if (d.visits.error) return <Notice kind="error">{t('adm.loadError', { msg: d.visits.error.message })}</Notice>
  if (access('visits') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  const canEdit = access('visits') === 'editable'
  const thisMonth = todayIso().slice(0, 7)
  const lastMonth = (() => { const x = new Date(); x.setDate(1); x.setMonth(x.getMonth() - 1); return x.toISOString().slice(0, 7) })()
  const nThis = all.filter(v => v.occurred_on.startsWith(thisMonth)).length
  const nLast = all.filter(v => v.occurred_on.startsWith(lastMonth)).length
  // The exception to act on: schools with no visit for the number of days set in Admin (30 by default).
  const lastVisit = new Map<string, string>()
  for (const v of all) if (v.site_id && (!lastVisit.has(v.site_id) || lastVisit.get(v.site_id)! < v.occurred_on)) lastVisit.set(v.site_id, v.occurred_on)
  const cutoff = daysAgo(staleDays)
  const stale = sites.filter(s => (lastVisit.get(s.id) ?? '') < cutoff)
  const open = panel.open && panel.open !== 'new' ? all.find(v => v.id === panel.open) : null

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('vis.title')}</h1>
          <p className="text-ink-soft">{t('vis.sub', { n: nThis, last: nLast })}</p>
        </div>
        {canEdit && <Button onClick={() => window.matchMedia('(min-width: 1024px)').matches ? panel.show('new') : nav('/visits/new')}>{t('nav.addVisit')}</Button>}
      </div>
      {msg && <Notice kind="success">{msg}</Notice>}
      {stale.length > 0 && (
        <Notice kind="error">{t('vis.stale', { n: stale.length, days: staleDays })} {stale.slice(0, 6).map(s => `${s.name} (${lastVisit.get(s.id) ? fmtDate(lastVisit.get(s.id)!) : t('vis.never')})`).join(', ')}{stale.length > 6 ? ` ${t('stf.more', { n: stale.length - 6 })}` : ''}</Notice>
      )}

      <div className="grid gap-3 rounded-lg border border-line bg-white p-3 sm:grid-cols-2 lg:grid-cols-5">
        <Field label={t('cas.search')}><SearchInput placeholder={t('vis.searchPlaceholder')} value={q} onChange={e => setQ(e.target.value)} /></Field>
        <Field label={t('vis.type')}><Select value={type} placeholder={t('vis.anyType')} options={d.av.options('interaction_type')} onChange={e => setType(e.target.value)} /></Field>
        <Field label={t('f.site')}><Lookup label={t('f.site')} value={site} allLabel={t('list.allSchools')} options={sites.map(s => ({ value: s.id, label: s.name }))} onChange={setSite} /></Field>
        <Field label={t('vis.staff')}><Lookup label={t('vis.staff')} value={staffF} allLabel={t('vis.anyone')} options={(d.staff.data ?? []).map(s => ({ value: s.person.id, label: s.name }))} onChange={setStaffF} /></Field>
        <Field label={t('vis.when')}><Select value={period} options={PERIODS.map(p => ({ value: p, label: t(`vis.period.${p}`) }))} onChange={e => setPeriod(e.target.value as typeof period)} /></Field>
      </div>
      <FilterSummary shown={shown.length} total={all.length} onReset={() => { setQ(''); setType(''); setSite(''); setStaffF(''); setPeriod('all') }} chips={[
        ...(needle ? [{ label: `${t('cas.search')}: ${q.trim()}`, onRemove: () => setQ('') }] : []),
        ...(type ? [{ label: `${t('vis.type')}: ${d.av.label('interaction_type', type)}`, onRemove: () => setType('') }] : []),
        ...(site ? [{ label: `${t('f.site')}: ${siteName(site)}`, onRemove: () => setSite('') }] : []),
        ...(staffF ? [{ label: `${t('vis.staff')}: ${staffName(staffF)}`, onRemove: () => setStaffF('') }] : []),
        ...(period !== 'all' ? [{ label: `${t('vis.when')}: ${t(`vis.period.${period}`)}`, onRemove: () => setPeriod('all') }] : []),
      ]} />
      {anchor}

      {shown.length === 0 ? <Notice>{all.length ? t('vis.noneMatch') : t('vis.none')}</Notice> : <>
        <ul className="space-y-2 sm:hidden">
          {pageRows.map(v => (
            <li key={v.id}>
              <button type="button" onClick={() => nav(`/visits/${v.id}`)} className="block w-full rounded-lg border border-line bg-white p-3 text-left">
                <span className="flex items-start justify-between gap-2">
                  <span className="font-medium">{who(v)}</span>
                  <span className="flex items-center gap-1 whitespace-nowrap text-[13px] tabular-nums text-ink-soft">{fmtDate(v.occurred_on)}<ChevronRight aria-hidden className="size-5" /></span>
                </span>
                <span className="mt-1 block text-[13px] text-ink-soft">{[d.av.label('interaction_type', v.interaction_type), staffName(v.staff_id)].filter(Boolean).join(' · ')}</span>
                {v.topics && <span className="mt-1 block truncate text-[14px]">{v.topics}</span>}
              </button>
            </li>
          ))}
        </ul>
        <div className="hidden rounded-lg border border-line bg-white sm:block lg:overflow-clip">
          <table className="w-full table-fixed text-left text-[15px]">
            <thead className="sticky top-[var(--app-header,0px)] z-10 border-b border-line bg-surface-2 text-[14px] text-ink-soft">
              <tr>
                <th scope="col" className="w-28 px-4 py-2 font-medium">{t('f.date')}</th>
                <th scope="col" className="w-40 px-3 py-2 font-medium">{t('vis.type')}</th>
                <th scope="col" className="px-3 py-2 font-medium">{t('vis.who')}</th>
                <th scope="col" className="w-40 px-3 py-2 font-medium">{t('vis.staff')}</th>
                <th scope="col" className="px-3 py-2 font-medium">{t('vis.topics')}</th>
                <th scope="col" className="w-10"><span className="sr-only">{t('common.view')}</span></th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map(v => (
                <tr key={v.id} className={`relative border-b border-line last:border-0 hover:bg-paper ${panel.open === v.id ? 'bg-accent' : ''}`}>
                  <td className="whitespace-nowrap px-4 py-2.5 tabular-nums">
                    <Link to={`/visits/${v.id}`} onClick={panel.openOnWide(v.id)} className="after:absolute after:inset-0">{fmtDate(v.occurred_on)}</Link>
                  </td>
                  <td className="truncate px-3 py-2.5">{d.av.label('interaction_type', v.interaction_type)}</td>
                  <td className="truncate px-3 py-2.5 font-medium" title={who(v)}>{who(v)}{v.headcount ? <span className="font-normal text-ink-soft"> · {t('vis.people', { n: v.headcount })}</span> : null}</td>
                  <td className="truncate px-3 py-2.5">{staffName(v.staff_id) || '—'}</td>
                  <td className="truncate px-3 py-2.5 text-ink-soft" title={v.topics ?? ''}>{v.topics || '—'}</td>
                  <td className="pr-3"><ChevronRight aria-hidden className="size-5 text-ink-soft" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>}
      {pager}

      <RecordPanel open={!!panel.open} onClose={() => panel.show(null)} title={open ? who(open) : t('nav.addVisit')}>
        {panel.open && (panel.open === 'new' || open) && (
          <VisitForm key={panel.open} visit={open ?? null} data={d} canEdit={canEdit}
            onDone={isNew => { setMsg(t(isNew ? 'vis.added' : 'vis.saved')); panel.show(null) }} onCancel={() => panel.show(null)} />
        )}
      </RecordPanel>
    </div>
  )
}

/** /visits/new and /visits/:id on phones (and from a copied link): the same form as the side panel, on its own page. */
export function VisitPage({ id }: { id?: string }) {
  const t = useT()
  const nav = useNavigate()
  const d = useVisitData()
  const { access, isLoading } = useModuleAccess()
  if (isLoading || d.loading) return <p>{t('common.loading')}</p>
  if (access('visits') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  const visit = id ? (d.visits.data ?? []).find(v => v.id === id) : null
  if (id && !visit) return <Notice kind="error">{t('vis.notFound')}</Notice>
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <p><Link to="/visits" className="text-forest underline-offset-2 hover:underline">{t('vis.back')}</Link></p>
      <VisitForm visit={visit ?? null} data={d} canEdit={access('visits') === 'editable'} onDone={() => nav('/visits')} onCancel={() => nav('/visits')} />
    </div>
  )
}

type Form = { interaction_type: string; occurred_on: string; staff_id: string; person_id: string; site_id: string; headcount: string; topics: string; notes: string; actions: string }

function VisitForm({ visit, data: d, canEdit, onDone, onCancel }: { visit: Visit | null; data: ReturnType<typeof useVisitData>; canEdit: boolean; onDone: (isNew: boolean) => void; onCancel: () => void }) {
  const t = useT()
  const rm = useReadMode(!visit)
  const editable = canEdit && rm.editing
  const start: Form = {
    interaction_type: visit?.interaction_type ?? '', occurred_on: visit?.occurred_on ?? todayIso(), staff_id: visit?.staff_id ?? d.me,
    person_id: visit?.person_id ?? '', site_id: visit?.site_id ?? '', headcount: visit?.headcount != null ? String(visit.headcount) : '',
    topics: visit?.topics ?? '', notes: visit?.notes ?? '', actions: visit?.actions ?? '',
  }
  const [f, setF] = useState(start)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const { allow } = useUnsavedChanges(editable && JSON.stringify(f) !== JSON.stringify(start))
  const aboutPerson = PERSON_TYPES.includes(f.interaction_type)
  const group = GROUP_TYPES.includes(f.interaction_type)
  const check = (k: keyof Form, v: Form): string => {
    if (k === 'interaction_type') return v.interaction_type ? '' : 'vis.v.type'
    if (k === 'occurred_on') return !v.occurred_on ? 'v.date' : v.occurred_on > todayIso() ? 'v.notFuture' : ''
    if (k === 'person_id') return PERSON_TYPES.includes(v.interaction_type) && !v.person_id ? 'vis.v.person' : ''
    if (k === 'site_id') return !PERSON_TYPES.includes(v.interaction_type) && v.interaction_type && !v.site_id ? 'vis.v.site' : ''
    if (k === 'headcount') return v.headcount && (!/^\d+$/.test(v.headcount) || Number(v.headcount) < 1 || Number(v.headcount) > 5000) ? 'vis.v.headcount' : ''
    if (k === 'topics') return v.topics.trim() || v.notes.trim() ? '' : 'vis.v.topics'
    return ''
  }
  const blur = (k: keyof Form) => () => setErrors(e => ({ ...e, [k]: check(k, f) }))
  const set = (k: keyof Form) => (v: string) => { const n = { ...f, [k]: v }; if (k === 'person_id' && v) n.site_id = d.people.get(v)?.person.site_id ?? n.site_id; setF(n); if (errors[k]) setErrors(e => ({ ...e, [k]: check(k, n) })) }
  const e = (k: string) => errors[k] ? t(errors[k]) : undefined
  const keys: (keyof Form)[] = ['interaction_type', 'occurred_on', 'person_id', 'site_id', 'headcount', 'topics']

  async function save() {
    const errs = Object.fromEntries(keys.map(k => [k, check(k, f)]).filter(([, v]) => v))
    setErrors(errs)
    if (Object.keys(errs).length) { document.querySelector<HTMLElement>('[data-visit-form] [aria-invalid=true]')?.focus(); return }
    setBusy(true); setErr(null)
    const row = {
      interaction_type: f.interaction_type, occurred_on: f.occurred_on, staff_id: f.staff_id || null,
      person_id: aboutPerson ? f.person_id : null, site_id: f.site_id || null, headcount: group && f.headcount ? Number(f.headcount) : null,
      topics: f.topics.trim() || null, notes: f.notes.trim() || null, actions: f.actions.trim() || null,
    }
    try {
      allow()
      await saveRows([visit ? { table: 'interaction', op: 'update', row: { id: visit.id, ...row } }
        : { table: 'interaction', op: 'insert', row: { id: uuid(), client_id: d.client_id, source_system: 'app', ...row } }])
      track(visit ? 'visit_updated' : 'visit_added', { type: f.interaction_type })
      onDone(!visit)
    } catch (x: any) { allow(false); setErr(t('adm.saveError', { msg: x.message ?? String(x) })) } finally { setBusy(false) }
  }

  const sites = d.setup.data?.sites ?? []
  return (
    <div ref={rm.root} data-readmode={!editable ? '' : undefined} className="space-y-4" data-visit-form>
      <div className="flex flex-wrap items-start justify-between gap-3"><h2 className="text-xl font-bold">{visit ? (rm.editing ? t('vis.editTitle') : t('read.details')) : t('nav.addVisit')}</h2><EditButton show={canEdit && !rm.editing} onEdit={rm.edit} /></div>
      {err && <Notice kind="error">{err}</Notice>}
      <fieldset disabled={!editable || busy} className="space-y-4 rounded-lg border border-line bg-white p-4">
        <legend className="sr-only">{t('vis.what')}</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('vis.type')} required error={e('interaction_type')}>
            <Select aria-invalid={!!e('interaction_type')} value={f.interaction_type} placeholder={t('common.choose')} options={d.av.options('interaction_type')} onChange={ev => set('interaction_type')(ev.target.value)} onBlur={blur('interaction_type')} />
          </Field>
          <Field label={t('f.date')} required error={e('occurred_on')}>
            <Input type="date" max={todayIso()} aria-invalid={!!e('occurred_on')} value={f.occurred_on} onChange={ev => set('occurred_on')(ev.target.value)} onBlur={blur('occurred_on')} />
          </Field>
        </div>
        {aboutPerson && (
          <Field label={t('vis.person')} required error={e('person_id')} hint={t('vis.personHint')}>
            <Lookup label={t('vis.person')} invalid={!!e('person_id')} value={f.person_id} placeholder={t('common.choose')}
              options={(d.enr.data ?? []).map(x => ({ value: x.person.id, label: `${x.person.person_pii?.full_name ?? t('common.unnamed')}${x.person.external_id ? ` (${x.person.external_id})` : ''}` }))} onChange={set('person_id')} />
          </Field>
        )}
        {f.interaction_type && (
          <Field label={t('f.site')} required={!aboutPerson} error={e('site_id')} hint={aboutPerson ? t('vis.siteFromPerson') : undefined}>
            <Lookup label={t('f.site')} invalid={!!e('site_id')} value={f.site_id} placeholder={t('common.choose')} options={sites.map(s => ({ value: s.id, label: s.name }))} onChange={set('site_id')} />
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('vis.staff')} hint={t('vis.staffHint')}>
            <Lookup label={t('vis.staff')} value={f.staff_id} allLabel={t('vis.noStaff')} options={(d.staff.data ?? []).filter(s => s.active).map(s => ({ value: s.person.id, label: s.name }))} onChange={set('staff_id')} />
          </Field>
          {group && (
            <Field label={t('vis.headcount')} error={e('headcount')}>
              <Input inputMode="numeric" aria-invalid={!!e('headcount')} value={f.headcount} onChange={ev => set('headcount')(ev.target.value.replace(/\D/g, ''))} onBlur={blur('headcount')} />
            </Field>
          )}
        </div>
      </fieldset>
      <fieldset disabled={!editable || busy} className="space-y-4 rounded-lg border border-line bg-white p-4">
        <legend className="sr-only">{t('vis.what')}</legend>
        <h3 className="text-base font-semibold">{t('vis.what')}</h3>
        <Field label={t('vis.topics')} required error={e('topics')} hint={t('vis.topicsHint')}>
          <Input aria-invalid={!!e('topics')} value={f.topics} onChange={ev => set('topics')(ev.target.value)} onBlur={blur('topics')} />
        </Field>
        <Field label={t('vis.notes')}><Textarea value={f.notes} onChange={ev => set('notes')(ev.target.value)} /></Field>
        <Field label={t('vis.actions')} hint={t('vis.actionsHint')}><Textarea value={f.actions} onChange={ev => set('actions')(ev.target.value)} /></Field>
      </fieldset>
      {visit && <AuditInfo row={visit} />}
      {editable && (
        <div className="sticky bottom-0 -mx-1 flex gap-3 bg-paper/95 px-1 py-3 backdrop-blur">
          <Button onClick={save} disabled={busy}>{busy ? t('common.saving') : visit ? t('stf.saveChanges') : t('vis.save')}</Button>
          <Button variant="quiet" onClick={visit ? () => { setF(start); setErrors({}); setErr(null); rm.view() } : onCancel}>{t('common.cancel')}</Button>
        </div>
      )}
    </div>
  )
}
