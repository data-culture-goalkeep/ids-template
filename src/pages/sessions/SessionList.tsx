import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useSession } from '../../lib/session'
import { fmtDate, useAllowedValues, useEnrollments, useSetup } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import type { Session } from '../../lib/sessions'
import { Badge, ButtonLink, Field, Notice, Select } from '../../components/ui'
import { FilterSummary, usePaged } from '../../components/ListTools'
import { Lookup } from '../../components/Lookup'

export function SessionList() {
  const { appUser } = useSession()
  const { lang } = useLang()
  const t = useT()
  const [params, setParams] = useSearchParams()
  const client_id = appUser?.client_id
  const setup = useSetup(client_id)
  const year = setup.data?.currentYear
  const av = useAllowedValues(['session_status'], lang)
  const sessions = useRows<Session>('session', { client_id }, { enabled: !!client_id, order: 'planned_on', desc: true })
  const subjects = useRows<{ id: string; name: string }>('subject', { client_id }, { enabled: !!client_id })
  const enr = useEnrollments(client_id, year?.id)
  const { access } = useModuleAccess()
  const [cls, setCls] = useState(params.get('class') ?? '')
  const [status, setStatus] = useState('')
  const saved = params.get('saved')

  const classes = useMemo(() => (setup.data?.cohorts ?? []).filter(c => c.time_period_id === year?.id), [setup.data, year])
  const className = (id: string | null) => classes.find(c => c.id === id)?.name ?? '—'
  const enrolled = useMemo(() => {
    const n = new Map<string, number>()
    for (const e of enr.data ?? []) if (e.status === 'active' && e.cohort_id) n.set(e.cohort_id, (n.get(e.cohort_id) ?? 0) + 1)
    return n
  }, [enr.data])
  const rows = useMemo(() => (sessions.data ?? [])
    .filter(s => classes.some(c => c.id === s.cohort_id) && (!cls || s.cohort_id === cls) && (!status || s.status === status))
    .map(s => ({ ...s, date: s.held_on ?? s.planned_on }))
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')), [sessions.data, classes, cls, status])
  const yearTotal = useMemo(() => (sessions.data ?? []).filter(s => classes.some(c => c.id === s.cohort_id)).length, [sessions.data, classes])
  const { pageRows, pager, anchor } = usePaged(rows, 'sessions', [cls, status])
  const pickClass = (v: string) => { setCls(v); setParams(v ? { class: v } : {}, { replace: true }) }

  if (setup.isLoading || sessions.isLoading || av.isLoading) return <p>{t('common.loading')}</p>
  if (sessions.error) return <Notice kind="error">{t('ses.loadError', { msg: sessions.error.message })}</Notice>
  if (access('delivery') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  const canEdit = access('delivery') === 'editable'
  const subjectName = (id: string | null) => subjects.data?.find(s => s.id === id)?.name ?? '—'
  const attendanceText = (s: Session) => s.status === 'held' && s.headcount != null
    ? t('ses.present', { n: s.headcount, total: enrolled.get(s.cohort_id ?? '') ?? '?' }) : '—'

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold">{t('ses.title')}</h1>
          <p className="text-ink-soft">{t('ses.count', { n: rows.length, year: year?.name ?? '' })}</p>
        </div>
        {canEdit && <ButtonLink to={`/sessions/new${cls ? `?class=${cls}` : ''}`}>{t('nav.logSession')}</ButtonLink>}
      </div>
      {saved && <Notice kind="success">{t('ses.saved')}</Notice>}
      <div className="grid gap-3 sm:grid-cols-2 lg:max-w-2xl">
        <Field label={t('f.class')}>
          <Lookup label={t('f.class')} value={cls} allLabel={t('ses.allClasses')} options={classes.map(c => ({ value: c.id, label: c.name }))}
            onChange={pickClass} />
        </Field>
        <Field label={t('f.status')}>
          <Select value={status} placeholder={t('list.anyStatus')} options={av.options('session_status')} onChange={e => setStatus(e.target.value)} />
        </Field>
      </div>

      <FilterSummary shown={rows.length} total={yearTotal} onReset={() => { pickClass(''); setStatus('') }} chips={[
        ...(cls ? [{ label: `${t('f.class')}: ${className(cls)}`, onRemove: () => pickClass('') }] : []),
        ...(status ? [{ label: `${t('f.status')}: ${av.label('session_status', status)}`, onRemove: () => setStatus('') }] : []),
      ]} />
      {anchor}
      {rows.length === 0 ? <Notice>{t('ses.none')}</Notice> : <>
        {/* Wide screens: a table */}
        <div className="hidden overflow-clip rounded-lg border border-line bg-white md:block">
          <table className="w-full text-left text-[15px]">
            <thead className="sticky top-[var(--app-header,0px)] z-10 border-b border-line bg-paper text-[14px] text-ink-soft">
              <tr><th className="px-4 py-2 font-medium">{t('f.date')}</th><th className="px-4 py-2 font-medium">{t('f.class')}</th><th className="px-4 py-2 font-medium">{t('f.topic')}</th>
                <th className="px-4 py-2 font-medium">{t('f.subject')}</th><th className="px-4 py-2 font-medium">{t('ses.attendance')}</th><th className="px-4 py-2 font-medium">{t('f.status')}</th>
                <th className="w-10"><span className="sr-only">{t('common.view')}</span></th></tr>
            </thead>
            <tbody>
              {pageRows.map(s => (
                <tr key={s.id} className="relative border-b border-line last:border-0 hover:bg-paper">
                  {/* The date is the row's one link, stretched over the whole row. */}
                  <td className="whitespace-nowrap px-4 py-2 tabular-nums"><Link to={`/sessions/${s.id}`} aria-label={t('ses.openSession', { cls: className(s.cohort_id), date: fmtDate(s.date) })} className="font-medium text-forest after:absolute after:inset-0">{fmtDate(s.date)}</Link></td>
                  <td className="px-4 py-2">{className(s.cohort_id)}</td>
                  <td className="px-4 py-2">{s.topic ?? '—'}</td>
                  <td className="px-4 py-2">{subjectName(s.subject_id)}</td>
                  <td className="whitespace-nowrap px-4 py-2 tabular-nums">{attendanceText(s)}</td>
                  <td className="px-4 py-2"><Badge value={s.status} label={av.label('session_status', s.status)} /></td>
                  <td className="pr-3"><ChevronRight aria-hidden className="size-5 text-ink-soft" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* Phones: one card per session, the whole card opens it */}
        <ul className="space-y-2 md:hidden">
          {pageRows.map(s => (
            <li key={s.id}>
              <Link to={`/sessions/${s.id}`} className="block rounded-lg border border-line bg-white p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold">{s.topic ?? t('ses.noTopic')}</p>
                  <Badge value={s.status} label={av.label('session_status', s.status)} />
                </div>
                <p className="text-[14px] text-ink-soft">{fmtDate(s.date)} · {className(s.cohort_id)}</p>
                {s.status === 'held' && <p className="mt-1 text-[14px] tabular-nums">{attendanceText(s)}</p>}
              </Link>
            </li>
          ))}
        </ul>
        {pager}
      </>}
    </div>
  )
}
