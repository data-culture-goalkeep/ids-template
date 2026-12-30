import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useSession } from '../../lib/session'
import { fmtDate, useAllowedValues } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { todayIso, useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { isEmployer, payRange, type Employer, type Opening, type Placement } from '../../lib/jobs'
import { Badge, ButtonLink, Field, Notice, SearchInput, Select } from '../../components/ui'
import { Lookup } from '../../components/Lookup'
import { FilterSummary, usePaged } from '../../components/ListTools'

/** Every job opening: how many places are filled, how many candidates are in play, and which close soon. */
export function JobList() {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const t = useT()
  const [params] = useSearchParams()
  const av = useAllowedValues(['job_opening_status', 'employment_type'], lang)
  const jobs = useRows<Opening>('job_opening', { client_id }, { enabled: !!client_id })
  const orgs = useRows<Employer>('organisation', { client_id }, { enabled: !!client_id })
  const pls = useRows<Placement>('placement', { client_id }, { enabled: !!client_id })
  const { access } = useModuleAccess()
  const [q, setQ] = useState('')
  const [employer, setEmployer] = useState('')
  const [status, setStatus] = useState('open')
  const today = todayIso()

  const empName = (id: string | null) => orgs.data?.find(o => o.id === id)?.name ?? '—'
  const stats = useMemo(() => {
    const m = new Map<string, { joined: number; inPlay: number }>()
    for (const p of pls.data ?? []) {
      if (!p.job_opening_id) continue
      const s = m.get(p.job_opening_id) ?? { joined: 0, inPlay: 0 }
      if (p.stage === 'joined' || p.stage === 'left') s.joined++
      else if (!['rejected', 'withdrawn'].includes(p.stage ?? '')) s.inPlay++
      m.set(p.job_opening_id, s)
    }
    return m
  }, [pls.data])
  const all = jobs.data ?? []
  const needle = q.trim().toLowerCase()
  const shown = useMemo(() => all.filter(j => (!status || j.status === status) && (!employer || j.employer_organisation_id === employer)
    && (!needle || [j.title, j.job_role, empName(j.employer_organisation_id)].some(x => x?.toLowerCase().includes(needle))))
    .sort((a, b) => (a.closes_on ?? '9').localeCompare(b.closes_on ?? '9')), [all, status, employer, needle, orgs.data]) // eslint-disable-line
  const { pageRows, pager, anchor } = usePaged(shown, 'jobs', [q, employer, status])

  if (jobs.isLoading || orgs.isLoading || pls.isLoading || av.isLoading) return <p>{t('common.loading')}</p>
  if (access('livelihood') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  const canEdit = access('livelihood') === 'editable'
  const employers = (orgs.data ?? []).filter(isEmployer)
  const open = all.filter(j => j.status === 'open')
  const places = open.reduce((a, j) => a + (j.openings_count ?? 0), 0)
  const filled = open.reduce((a, j) => a + (stats.get(j.id)?.joined ?? 0), 0)
  const closingSoon = open.filter(j => j.closes_on && j.closes_on >= today && j.closes_on <= addDays(today, 7)).length

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold">{t('job.title')}</h1>
          <p className="text-ink-soft">{t('job.sub', { open: open.length, filled, places })}{closingSoon > 0 && <> · <span className="font-medium text-[#7a5200]">{t('job.closingSoon', { n: closingSoon })}</span></>}</p>
        </div>
        {canEdit && <ButtonLink to="/jobs/new">{t('nav.addJob')}</ButtonLink>}
      </div>
      {params.get('saved') && <Notice kind="success">{t('job.saved')}</Notice>}
      {employers.length === 0 && <Notice>{t('job.noEmployers')} {access('admin') === 'editable' && <Link className="underline" to="/admin/employers">{t('job.addEmployers')}</Link>}</Notice>}

      <div className="grid gap-3 rounded-lg border border-line bg-white p-3 sm:grid-cols-3">
        <Field label={t('cas.search')}><SearchInput placeholder={t('job.searchPlaceholder')} value={q} onChange={e => setQ(e.target.value)} /></Field>
        <Field label={t('job.employer')}><Lookup label={t('job.employer')} value={employer} allLabel={t('job.anyEmployer')} options={employers.map(o => ({ value: o.id, label: o.name }))} onChange={setEmployer} /></Field>
        <Field label={t('f.status')}><Select value={status} placeholder={t('list.anyStatus')} options={av.options('job_opening_status')} onChange={e => setStatus(e.target.value)} /></Field>
      </div>
      <FilterSummary shown={shown.length} total={all.length} onReset={() => { setQ(''); setEmployer(''); setStatus('') }} chips={[
        ...(q.trim() ? [{ label: `${t('cas.search')}: ${q.trim()}`, onRemove: () => setQ('') }] : []),
        ...(employer ? [{ label: `${t('job.employer')}: ${empName(employer)}`, onRemove: () => setEmployer('') }] : []),
        ...(status ? [{ label: `${t('f.status')}: ${av.label('job_opening_status', status)}`, onRemove: () => setStatus('') }] : []),
      ]} />
      {anchor}

      {shown.length === 0 ? <Notice>{all.length ? t('job.noneMatch') : t('job.none')}</Notice> : <>
        <div className="hidden overflow-clip rounded-lg border border-line bg-white md:block">
          <table className="w-full table-fixed text-left text-[15px]">
            <colgroup><col className="w-[32%]" /><col className="w-[15%]" /><col className="w-[13%]" /><col className="w-[15%]" /><col className="w-[12%]" /><col className="w-[10%]" /><col className="w-[3%]" /></colgroup>
            <thead className="sticky top-0 z-10 border-b border-line bg-paper text-[14px] text-ink-soft">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">{t('job.job')}</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">{t('job.filled')}</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">{t('job.inPlay')}</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">{t('job.pay')}</th>
                <th scope="col" className="px-3 py-2 font-medium">{t('job.closes')}</th>
                <th scope="col" className="px-3 py-2 font-medium">{t('f.status')}</th>
                <th scope="col"><span className="sr-only">{t('common.view')}</span></th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map(j => {
                const s = stats.get(j.id) ?? { joined: 0, inPlay: 0 }
                const late = j.status === 'open' && !!j.closes_on && j.closes_on < today
                return (
                  <tr key={j.id} className="relative border-b border-line last:border-0 hover:bg-paper">
                    <td className="px-4 py-3">
                      <Link to={`/jobs/${j.id}`} className="block truncate font-medium after:absolute after:inset-0">{j.title}</Link>
                      <span className="block truncate text-[13px] text-ink-soft">{empName(j.employer_organisation_id)} · {av.label('employment_type', j.employment_type)}</span>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">{t('job.ofPlaces', { n: s.joined, of: j.openings_count ?? 0 })}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{s.inPlay}</td>
                    <td className="px-3 py-3 text-right text-[14px] tabular-nums">{payRange(j) ?? '—'}</td>
                    <td className={`px-3 py-3 text-[14px] tabular-nums ${late ? 'font-medium text-alert' : ''}`}>{j.closes_on ? (late ? t('job.closedOn', { date: fmtDate(j.closes_on) }) : fmtDate(j.closes_on)) : '—'}</td>
                    <td className="px-3 py-3"><Badge value={j.status ?? 'open'} label={av.label('job_opening_status', j.status)} /></td>
                    <td className="pr-3"><ChevronRight aria-hidden className="size-5 text-ink-soft" /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <ul className="space-y-2 md:hidden">
          {pageRows.map(j => {
            const s = stats.get(j.id) ?? { joined: 0, inPlay: 0 }
            return (
              <li key={j.id}>
                <Link to={`/jobs/${j.id}`} className="block rounded-lg border border-line bg-white p-3">
                  <div className="flex items-start justify-between gap-2"><p className="font-medium">{j.title}</p><Badge value={j.status ?? 'open'} label={av.label('job_opening_status', j.status)} /></div>
                  <p className="text-[14px] text-ink-soft">{empName(j.employer_organisation_id)}</p>
                  <p className="text-[14px] tabular-nums">{t('job.ofPlaces', { n: s.joined, of: j.openings_count ?? 0 })} · {t('job.candidatesN', { n: s.inPlay })}</p>
                </Link>
              </li>
            )
          })}
        </ul>
        {pager}
      </>}
    </div>
  )
}

function addDays(iso: string, n: number) { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
