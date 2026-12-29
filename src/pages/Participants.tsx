import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSession } from '../lib/session'
import { fmtDate, useAllowedValues, useEnrollments, useSetup } from '../lib/data'
import { useLang } from '../lib/lang'
import { useT } from '../lib/i18n'
import { EditIcon, Input, Notice, Select, StatusBadge } from '../components/ui'

export function Participants() {
  const { appUser } = useSession()
  const { lang } = useLang()
  const t = useT()
  const setup = useSetup(appUser?.client_id)
  const [yearId, setYearId] = useState<string>('')
  const year = yearId || setup.data?.currentYear?.id || ''
  const rows = useEnrollments(appUser?.client_id, year)
  const av = useAllowedValues(['gender', 'enrollment_status'], lang)
  const [q, setQ] = useState(''), [site, setSite] = useState(''), [grade, setGrade] = useState(''), [status, setStatus] = useState('')

  const siteName = useMemo(() => new Map((setup.data?.sites ?? []).map(s => [s.id, s.name])), [setup.data])
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return (rows.data ?? []).filter(r =>
      (!needle || (r.person.person_pii?.full_name ?? '').toLowerCase().includes(needle) || (r.person.external_id ?? '').toLowerCase().includes(needle)) &&
      (!site || r.person.site_id === site) && (!grade || r.grade === grade) && (!status || r.status === status))
  }, [rows.data, q, site, grade, status])
  const grades = [...new Set((rows.data ?? []).map(r => r.grade).filter(Boolean) as string[])].sort()
  const active = (rows.data ?? []).filter(r => r.status === 'active').length

  if (setup.error || rows.error) return <Notice kind="error">{t('list.loadError', { msg: (setup.error ?? rows.error)?.message ?? '' })}</Notice>

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('list.title')}</h1>
          <p className="text-ink-soft">{rows.isLoading ? t('common.loading') : t('list.count', { active, total: rows.data?.length ?? 0 })}</p>
        </div>
        <label className="text-sm">
          <span className="mb-1 block font-medium">{t('list.year')}</span>
          <Select value={year} onChange={e => setYearId(e.target.value)} options={(setup.data?.years ?? []).map(y => ({ value: y.id, label: y.name }))} />
        </label>
      </div>

      <div className="grid gap-3 rounded-lg border border-line bg-white p-3 sm:grid-cols-4">
        <label className="sm:col-span-1"><span className="sr-only">{t('list.search')}</span>
          <Input type="search" placeholder={t('list.search')} value={q} onChange={e => setQ(e.target.value)} /></label>
        <label><span className="sr-only">{t('f.site')}</span>
          <Select value={site} onChange={e => setSite(e.target.value)} placeholder={t('list.allSchools')} options={(setup.data?.sites ?? []).map(s => ({ value: s.id, label: s.name }))} /></label>
        <label><span className="sr-only">{t('col.grade')}</span>
          <Select value={grade} onChange={e => setGrade(e.target.value)} placeholder={t('list.allGrades')} options={grades.map(g => ({ value: g, label: t('common.grade', { g }) }))} /></label>
        <label><span className="sr-only">{t('col.status')}</span>
          <Select value={status} onChange={e => setStatus(e.target.value)} placeholder={t('list.anyStatus')} options={av.options('enrollment_status')} /></label>
      </div>

      {!rows.isLoading && list.length === 0 && (
        <Notice>{t('list.none')} <Link to="/enroll" className="font-semibold underline">{t('nav.enroll')}</Link> {t('list.noneAction')}</Notice>
      )}

      {/* Phones: one card per person. Laptops: a table. */}
      <ul className="space-y-2 sm:hidden">
        {list.slice(0, 200).map(r => (
          <li key={r.id}>
            <Link to={`/participant/${r.person.id}`} className="block rounded-lg border border-line bg-white p-3">
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold">{r.person.person_pii?.full_name ?? t('common.unnamed')}</span>
                <span className="flex items-center gap-2"><StatusBadge value={r.status} label={av.label('enrollment_status', r.status)} /><span className="text-forest" aria-hidden><EditIcon /></span></span>
              </div>
              <p className="mt-1 text-[13px] text-ink-soft">{r.person.external_id ?? t('list.noId')} · {t('common.grade', { g: r.grade ?? '' })} · {siteName.get(r.person.site_id ?? '') ?? ''}</p>
            </Link>
          </li>
        ))}
      </ul>

      <div className="hidden overflow-x-auto rounded-lg border border-line bg-white sm:block">
        <table className="w-full text-left text-[15px]">
          <thead className="border-b border-line text-[13px] text-ink-soft">
            <tr>{(['col.name', 'col.id', 'col.gender', 'col.school', 'col.grade', 'col.enrolled', 'col.status'] as const).map(k => <th key={k} className="px-3 py-2 font-medium">{t(k)}</th>)}
              <th className="px-3 py-2 text-right font-medium">{t('common.edit')}</th></tr>
          </thead>
          <tbody>
            {list.slice(0, 500).map(r => (
              <tr key={r.id} className="border-b border-line last:border-0 hover:bg-paper">
                <td className="px-3 py-2"><Link to={`/participant/${r.person.id}`} className="font-medium text-forest underline-offset-2 hover:underline">{r.person.person_pii?.full_name ?? t('common.unnamed')}</Link></td>
                <td className="px-3 py-2 tabular-nums text-ink-soft">{r.person.external_id ?? '—'}</td>
                <td className="px-3 py-2">{av.label('gender', r.person.gender)}</td>
                <td className="px-3 py-2">{siteName.get(r.person.site_id ?? '') ?? '—'}</td>
                <td className="px-3 py-2 tabular-nums">{r.grade}</td>
                <td className="px-3 py-2 tabular-nums">{fmtDate(r.enrolled_on)}</td>
                <td className="px-3 py-2"><StatusBadge value={r.status} label={av.label('enrollment_status', r.status)} /></td>
                <td className="px-1 py-1 text-right">
                  <Link to={`/participant/${r.person.id}`} aria-label={t('common.editPerson', { name: r.person.person_pii?.full_name ?? t('common.unnamed') })} title={t('common.edit')}
                    className="inline-flex size-11 items-center justify-center rounded-md text-forest hover:bg-paper"><EditIcon /></Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {list.length > 500 && <p className="text-[13px] text-ink-soft">{t('list.more', { n: list.length })}</p>}
    </div>
  )
}
