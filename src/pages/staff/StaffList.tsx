import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronRight, KeyRound } from 'lucide-react'
import { useSession } from '../../lib/session'
import { useAllowedValues, useSetup } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { useStaff, type Assignment, type StaffMember } from '../../lib/staff'
import { Badge, ButtonLink, Field, Notice, SearchInput, Select } from '../../components/ui'
import { Lookup } from '../../components/Lookup'
import { FilterSummary, usePaged } from '../../components/ListTools'
import { RecordPanel, useRecordPanel } from '../../components/RecordPanel'
import { StaffDetail } from './StaffDetail'

/** Everyone on staff, where each works now, and which classes have no teacher. */
export function StaffList() {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const t = useT()
  const [params] = useSearchParams()
  const setup = useSetup(client_id)
  const av = useAllowedValues(['assignment_role'], lang)
  const staff = useStaff(client_id)
  const subjects = useRows<{ id: string; name: string }>('subject', { client_id }, { enabled: !!client_id })
  const { access } = useModuleAccess()
  const [q, setQ] = useState('')
  const [site, setSite] = useState('')
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('active')
  const panel = useRecordPanel()

  const year = setup.data?.currentYear
  const sites = setup.data?.sites ?? []
  const siteName = (id: string | null) => sites.find(s => s.id === id)?.name ?? '—'
  const className = (id: string | null) => setup.data?.cohorts.find(c => c.id === id)?.name ?? ''
  const where = (a: Assignment) => [av.label('assignment_role', a.assignment_role), a.cohort_id ? className(a.cohort_id) : siteName(a.site_id),
    a.subject_id ? subjects.data?.find(s => s.id === a.subject_id)?.name : null].filter(Boolean).join(' · ')
  const all = staff.data ?? []
  const needle = q.trim().toLowerCase()
  const shown = useMemo(() => all.filter(m => (status === 'active' ? m.active : status === 'left' ? !m.active : true)
    && (!site || m.current.some(a => a.site_id === site) || m.person.site_id === site)
    && (!role || m.current.some(a => a.assignment_role === role))
    && (!needle || [m.name, m.phone, ...m.current.map(where)].some(x => x?.toLowerCase().includes(needle)))), [all, status, site, role, needle]) // eslint-disable-line
  const { pageRows, pager, anchor } = usePaged(shown, 'staff', [q, site, role, status])

  // This year's classes with no current teacher: the gap someone needs to fill.
  const uncovered = useMemo(() => (setup.data?.cohorts ?? []).filter(c => c.time_period_id === year?.id
    && !all.some(m => m.active && m.current.some(a => a.cohort_id === c.id && a.assignment_role === 'teacher'))), [setup.data, year, all])

  if (setup.isLoading || staff.isLoading || av.isLoading) return <p>{t('common.loading')}</p>
  if (access('staff') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  if (staff.error) return <Notice kind="error">{t('stf.loadError', { msg: staff.error.message })}</Notice>
  const canEdit = access('staff') === 'editable'
  const statusLabel = (m: StaffMember) => m.active ? t('stf.active') : t('stf.left')

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold">{t('stf.title')}</h1>
          <p className="text-ink-soft">{t('stf.sub', { n: all.filter(m => m.active).length })}</p>
        </div>
        {canEdit && <ButtonLink to="/staff/new">{t('nav.addStaff')}</ButtonLink>}
      </div>
      {params.get('saved') && <Notice kind="success">{t('stf.added')}</Notice>}
      {uncovered.length > 0 && (
        <Notice>
          <span className="font-medium">{t('stf.uncovered', { n: uncovered.length })}</span> {uncovered.slice(0, 6).map(c => c.name).join(', ')}{uncovered.length > 6 ? '…' : ''}
        </Notice>
      )}

      <div className="grid gap-3 rounded-lg border border-line bg-white p-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={t('cas.search')}><SearchInput placeholder={t('stf.searchPlaceholder')} value={q} onChange={e => setQ(e.target.value)} /></Field>
        <Field label={t('f.site')}><Lookup label={t('f.site')} value={site} allLabel={t('list.allSchools')} options={sites.map(s => ({ value: s.id, label: s.name }))} onChange={setSite} /></Field>
        <Field label={t('stf.role')}><Select value={role} placeholder={t('stf.anyRole')} options={av.options('assignment_role')} onChange={e => setRole(e.target.value)} /></Field>
        <Field label={t('f.status')}><Select value={status} placeholder={t('list.anyStatus')} options={[{ value: 'active', label: t('stf.active') }, { value: 'left', label: t('stf.left') }]} onChange={e => setStatus(e.target.value)} /></Field>
      </div>
      <FilterSummary shown={shown.length} total={all.length} onReset={() => { setQ(''); setSite(''); setRole(''); setStatus('') }} chips={[
        ...(q.trim() ? [{ label: `${t('cas.search')}: ${q.trim()}`, onRemove: () => setQ('') }] : []),
        ...(site ? [{ label: `${t('f.site')}: ${siteName(site)}`, onRemove: () => setSite('') }] : []),
        ...(role ? [{ label: `${t('stf.role')}: ${av.label('assignment_role', role)}`, onRemove: () => setRole('') }] : []),
        ...(status ? [{ label: `${t('f.status')}: ${status === 'active' ? t('stf.active') : t('stf.left')}`, onRemove: () => setStatus('') }] : []),
      ]} />
      {anchor}

      {shown.length === 0 ? <Notice>{all.length ? t('stf.noneMatch') : t('stf.none')}</Notice> : <>
        <div className="hidden overflow-clip rounded-lg border border-line bg-white md:block">
          <table className="w-full table-fixed text-left text-[15px]">
            <colgroup><col className="w-[26%]" /><col className="w-[44%]" /><col className="w-[14%]" /><col className="w-[12%]" /><col className="w-[4%]" /></colgroup>
            <thead className="sticky top-[var(--app-header,0px)] z-10 border-b border-line bg-paper text-[14px] text-ink-soft">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">{t('f.name')}</th>
                <th scope="col" className="px-3 py-2 font-medium">{t('stf.worksNow')}</th>
                <th scope="col" className="px-3 py-2 font-medium">{t('stf.signIn')}</th>
                <th scope="col" className="px-3 py-2 font-medium">{t('f.status')}</th>
                <th scope="col"><span className="sr-only">{t('common.view')}</span></th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map(m => (
                <tr key={m.person.id} className="relative border-b border-line align-top last:border-0 hover:bg-paper">
                  <td className="px-4 py-3">
                    <Link to={`/staff/${m.person.id}`} onClick={panel.openOnWide(m.person.id)} className="block truncate font-medium after:absolute after:inset-0">{m.name || t('common.unnamed')}</Link>
                    <span className="block truncate text-[13px] text-ink-soft">{m.phone ?? t('stf.noPhone')}</span>
                  </td>
                  <td className="px-3 py-3 text-[14px]">
                    {m.current.length ? <ul>{m.current.slice(0, 3).map(a => <li key={a.id} className="truncate">{where(a)}</li>)}{m.current.length > 3 && <li className="text-ink-soft">{t('stf.more', { n: m.current.length - 3 })}</li>}</ul>
                      : <span className="text-ink-soft">{t('stf.noAssignment')}</span>}
                  </td>
                  <td className="px-3 py-3 text-[14px]">{m.user ? <span className="inline-flex items-center gap-1"><KeyRound aria-hidden className="size-4 text-forest" />{t('stf.hasSignIn')}</span> : <span className="text-ink-soft">—</span>}</td>
                  <td className="px-3 py-3"><Badge value={m.active ? 'active' : 'inactive'} label={statusLabel(m)} /></td>
                  <td className="pr-3 pt-3"><ChevronRight aria-hidden className="size-5 text-ink-soft" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="space-y-2 md:hidden">
          {pageRows.map(m => (
            <li key={m.person.id}>
              <Link to={`/staff/${m.person.id}`} className="block rounded-lg border border-line bg-white p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">{m.name || t('common.unnamed')}</p>
                  <Badge value={m.active ? 'active' : 'inactive'} label={statusLabel(m)} />
                </div>
                <p className="text-[14px] text-ink-soft">{m.current.length ? m.current.map(where).join('; ') : t('stf.noAssignment')}</p>
              </Link>
            </li>
          ))}
        </ul>
        {pager}
      </>}
      <RecordPanel open={!!panel.open} onClose={() => panel.show(null)} title={t('panel.staff')}>
        {panel.open && <StaffDetail key={panel.open} personId={panel.open} inPanel />}
      </RecordPanel>
    </div>
  )
}
