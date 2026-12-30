import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useSession } from '../../lib/session'
import { fmtDate, useAllowedValues, useEnrollments, useSetup } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { todayIso, useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { daysBetween, isOverdue, nextDue, staffOptions, type Case, type FollowUp, type StaffUser } from '../../lib/cases'
import { Badge, ButtonLink, Checkbox, Field, Notice, SearchInput, Select } from '../../components/ui'
import { Lookup } from '../../components/Lookup'
import { FilterSummary, usePaged } from '../../components/ListTools'
import { RecordPanel, useRecordPanel } from '../../components/RecordPanel'
import { CaseDetail } from './CaseDetail'

const LISTS = ['case_status', 'case_type', 'risk_level']

/** Everyone with an open concern: how serious, and when someone next needs to check in. Overdue follow-ups come first. */
export function CaseList() {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const t = useT()
  const [params] = useSearchParams()
  const setup = useSetup(client_id)
  const year = setup.data?.currentYear
  const av = useAllowedValues(LISTS, lang)
  const cases = useRows<Case>('case', { client_id }, { enabled: !!client_id, order: 'opened_on', desc: true })
  const fus = useRows<FollowUp>('follow_up', { client_id, follow_up_type: 'case' }, { enabled: !!client_id })
  const enr = useEnrollments(client_id, year?.id)
  const users = useRows<StaffUser>('app_user', { client_id }, { enabled: !!client_id })
  const staff = useMemo(() => staffOptions(users.data), [users.data])
  const ownerName = (id: string | null) => staff.find(o => o.value === id)?.label ?? t('cas.noOwner')
  const { access } = useModuleAccess()
  const [status, setStatus] = useState('not_closed')
  const [risk, setRisk] = useState('')
  const [cls, setCls] = useState('')
  const [owner, setOwner] = useState(params.get('owner') ?? '')
  const [overdueOnly, setOverdueOnly] = useState(false)
  const [q, setQ] = useState('')
  const today = todayIso()

  const people = useMemo(() => new Map((enr.data ?? []).map(e => [e.person.id, e])), [enr.data])
  const byCase = useMemo(() => {
    const m = new Map<string, FollowUp[]>()
    for (const f of fus.data ?? []) if (f.case_id) (m.get(f.case_id) ?? m.set(f.case_id, []).get(f.case_id)!).push(f)
    return m
  }, [fus.data])
  const rows = useMemo(() => (cases.data ?? []).map(c => {
    const next = c.status === 'closed' ? null : nextDue(byCase.get(c.id) ?? [])
    return { c, next, overdue: !!next && isOverdue(next, today), who: people.get(c.person_id) }
  }), [cases.data, byCase, people, today])
  // Search looks at the name, ID, concern and what's written about the case.
  const needle = q.trim().toLowerCase()
  function matches(r: (typeof rows)[number]) {
    if (!needle) return true
    return [r.who?.person.person_pii?.full_name, r.who?.person.external_id, av.label('case_type', r.c.case_type), r.c.attributes?.summary]
      .some(x => x?.toLowerCase().includes(needle))
  }
  const shown = rows
    .filter(r => (status === 'not_closed' ? r.c.status !== 'closed' : !status || r.c.status === status) && (!risk || r.c.risk_level === risk)
      && (!cls || r.c.cohort_id === cls) && (!owner || r.c.owner_user_id === owner) && (!overdueOnly || r.overdue) && matches(r))
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || (a.next?.due_on ?? '9').localeCompare(b.next?.due_on ?? '9'))
  const { pageRows, pager, anchor } = usePaged(shown, 'cases', [status, risk, cls, owner, overdueOnly, q])
  const panel = useRecordPanel()

  if (setup.isLoading || cases.isLoading || fus.isLoading || av.isLoading) return <p>{t('common.loading')}</p>
  if (access('case') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  if (cases.error) return <Notice kind="error">{t('cas.loadError', { msg: cases.error.message })}</Notice>
  const open = rows.filter(r => r.c.status !== 'closed')
  const nextText = (c: Case, next: FollowUp | null, overdue: boolean) => next?.due_on
    ? (overdue ? t('cas.overdueBy', { n: daysBetween(next.due_on, today) }) : t('cas.nextOn', { date: fmtDate(next.due_on) }))
    : c.status === 'closed' ? t('cas.closedOn', { date: fmtDate(c.closed_on) }) : t('cas.noneBooked')
  const classes = (setup.data?.cohorts ?? []).filter(c => c.time_period_id === year?.id)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold">{t('cas.title')}</h1>
          <p className="text-ink-soft">
            {t('cas.summary', { open: open.length, high: open.filter(r => r.c.risk_level === 'high').length })}
            {open.some(r => r.overdue) && <> · <span className="font-medium text-alert">{t('cas.overdueCount', { n: open.filter(r => r.overdue).length })}</span></>}
          </p>
        </div>
        {access('case') === 'editable' && <ButtonLink to="/cases/new">{t('nav.openCase')}</ButtonLink>}
      </div>
      {params.get('saved') && <Notice kind="success">{t('cas.saved')}</Notice>}

      <div className="grid gap-3 rounded-lg border border-line bg-white p-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2 lg:col-span-4">
          <Field label={t('cas.search')}>
            <SearchInput placeholder={t('cas.searchPlaceholder')} value={q} onChange={e => setQ(e.target.value)} />
          </Field>
        </div>
        <Field label={t('f.status')}>
          <Select value={status} options={[{ value: 'not_closed', label: t('cas.notClosed') }, ...av.options('case_status')]} placeholder={t('list.anyStatus')} onChange={e => setStatus(e.target.value)} />
        </Field>
        <Field label={t('f.risk')}>
          <Select value={risk} options={av.options('risk_level')} placeholder={t('cas.anyRisk')} onChange={e => setRisk(e.target.value)} />
        </Field>
        <Field label={t('f.class')}>
          <Lookup label={t('f.class')} value={cls} allLabel={t('ses.allClasses')} options={classes.map(c => ({ value: c.id, label: c.name }))} onChange={setCls} />
        </Field>
        <Field label={t('f.owner')}>
          <Lookup label={t('f.owner')} value={owner} allLabel={t('cas.anyOwner')} options={staff.map(o => o.value === appUser?.id ? { ...o, label: t('cas.me', { name: o.label }) } : o)} onChange={setOwner} />
        </Field>
        <div className="sm:col-span-2 lg:col-span-4"><Checkbox checked={overdueOnly} onChange={e => setOverdueOnly(e.target.checked)} label={t('cas.overdueOnly')} /></div>
      </div>

      <FilterSummary shown={shown.length} total={rows.length} onReset={() => { setStatus(''); setRisk(''); setCls(''); setOwner(''); setOverdueOnly(false); setQ('') }} chips={[
        ...(q.trim() ? [{ label: `${t('cas.search')}: ${q.trim()}`, onRemove: () => setQ('') }] : []),
        ...(status ? [{ label: `${t('f.status')}: ${status === 'not_closed' ? t('cas.notClosed') : av.label('case_status', status)}`, onRemove: () => setStatus('') }] : []),
        ...(risk ? [{ label: `${t('f.risk')}: ${av.label('risk_level', risk)}`, onRemove: () => setRisk('') }] : []),
        ...(cls ? [{ label: `${t('f.class')}: ${classes.find(c => c.id === cls)?.name ?? ''}`, onRemove: () => setCls('') }] : []),
        ...(owner ? [{ label: `${t('f.owner')}: ${ownerName(owner)}`, onRemove: () => setOwner('') }] : []),
        ...(overdueOnly ? [{ label: t('cas.overdueOnly'), onRemove: () => setOverdueOnly(false) }] : []),
      ]} />
      {anchor}
      {shown.length === 0 ? <Notice>{t('cas.none')}</Notice> : <>
        {/* Wide screens: a table with one column per field */}
        <div className="hidden overflow-clip rounded-lg border border-line bg-white md:block">
          <table className="w-full table-fixed text-left text-[15px]">
            <colgroup><col className="w-[23%]" /><col className="w-[20%]" /><col className="w-[19%]" /><col className="w-[14%]" /><col className="w-[10%]" /><col className="w-[11%]" /><col className="w-[3%]" /></colgroup>
            <thead className="sticky top-[var(--app-header,0px)] z-10 border-b border-line bg-paper text-[14px] text-ink-soft">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">{t('f.student')}</th>
                <th scope="col" className="px-3 py-2 font-medium">{t('cas.colConcern')}</th>
                <th scope="col" className="px-3 py-2 font-medium">{t('cas.colNext')}</th>
                <th scope="col" className="px-3 py-2 font-medium">{t('f.owner')}</th>
                <th scope="col" className="px-3 py-2 font-medium">{t('f.risk')}</th>
                <th scope="col" className="px-3 py-2 font-medium">{t('f.status')}</th>
                <th scope="col"><span className="sr-only">{t('common.view')}</span></th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map(({ c, next, overdue, who }) => {
                const name = who?.person.person_pii?.full_name ?? t('common.unnamed')
                return (
                  <tr key={c.id} className="relative border-b border-line last:border-0 hover:bg-paper">
                    <td className="px-4 py-3">
                      {/* The name is the link; it stretches over the whole row so the row is clickable. */}
                      <Link to={`/cases/${c.id}`} onClick={panel.openOnWide(c.id)} className="block truncate font-medium after:absolute after:inset-0">{name}</Link>
                      <span className="block truncate text-[13px] text-ink-soft">{who?.person.external_id ?? t('person.noId')} · {t('cas.openedOn', { date: fmtDate(c.opened_on) })}</span>
                    </td>
                    <td className="px-3 py-3">{av.label('case_type', c.case_type)}</td>
                    <td className={`px-3 py-3 text-[14px] tabular-nums ${overdue ? 'font-medium text-alert' : 'text-ink-soft'}`}>{nextText(c, next, overdue)}</td>
                    <td className="truncate px-3 py-3 text-[14px]">{ownerName(c.owner_user_id)}</td>
                    <td className="px-3 py-3">{c.risk_level && <Badge value={`risk_${c.risk_level}`} label={av.label('risk_level', c.risk_level)} />}</td>
                    <td className="px-3 py-3"><Badge value={c.status} label={av.label('case_status', c.status)} /></td>
                    <td className="pr-3"><ChevronRight aria-hidden className="size-5 text-ink-soft" /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {/* Phones: one card per case */}
        <ul className="space-y-2 md:hidden">
          {pageRows.map(({ c, next, overdue, who }) => (
            <li key={c.id}>
              <Link to={`/cases/${c.id}`} onClick={panel.openOnWide(c.id)} className="block rounded-lg border border-line bg-white p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">{who?.person.person_pii?.full_name ?? t('common.unnamed')}</p>
                  <div className="flex shrink-0 gap-1.5">
                    {c.risk_level && <Badge value={`risk_${c.risk_level}`} label={av.label('risk_level', c.risk_level)} />}
                    <Badge value={c.status} label={av.label('case_status', c.status)} />
                  </div>
                </div>
                <p className="text-[14px]">{av.label('case_type', c.case_type)}</p>
                <p className={`text-[14px] ${overdue ? 'font-medium text-alert' : 'text-ink-soft'}`}>{nextText(c, next, overdue)}</p>
                <p className="text-[13px] text-ink-soft">{t('cas.ownedBy', { name: ownerName(c.owner_user_id) })}</p>
              </Link>
            </li>
          ))}
        </ul>
        {pager}
      </>}
      <RecordPanel open={!!panel.open} onClose={() => panel.show(null)} title={t('panel.case')}>
        {panel.open && <CaseDetail key={panel.open} caseId={panel.open} inPanel />}
      </RecordPanel>
    </div>
  )
}
