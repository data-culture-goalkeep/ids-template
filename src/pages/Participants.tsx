import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSession } from '../lib/session'
import { fmtDate, useAllowedValues, useEnrollments, useSetup } from '../lib/data'
import { useLang } from '../lib/lang'
import { Input, Notice, Select, StatusBadge } from '../components/ui'

export function Participants() {
  const { appUser } = useSession()
  const { lang } = useLang()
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

  if (setup.error || rows.error) return <Notice kind="error">Couldn’t load participants: {(setup.error ?? rows.error)?.message}</Notice>

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">All participants</h1>
          <p className="text-ink-soft">{rows.isLoading ? 'Loading…' : `${active} active of ${rows.data?.length ?? 0} enrolled this year`}</p>
        </div>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Year</span>
          <Select value={year} onChange={e => setYearId(e.target.value)} options={(setup.data?.years ?? []).map(y => ({ value: y.id, label: y.name }))} />
        </label>
      </div>

      <div className="grid gap-3 rounded-lg border border-line bg-white p-3 sm:grid-cols-4">
        <label className="sm:col-span-1"><span className="sr-only">Search</span>
          <Input type="search" placeholder="Search name or ID" value={q} onChange={e => setQ(e.target.value)} /></label>
        <label><span className="sr-only">School or center</span>
          <Select value={site} onChange={e => setSite(e.target.value)} placeholder="All schools" options={(setup.data?.sites ?? []).map(s => ({ value: s.id, label: s.name }))} /></label>
        <label><span className="sr-only">Grade</span>
          <Select value={grade} onChange={e => setGrade(e.target.value)} placeholder="All grades" options={grades.map(g => ({ value: g, label: `Grade ${g}` }))} /></label>
        <label><span className="sr-only">Status</span>
          <Select value={status} onChange={e => setStatus(e.target.value)} placeholder="Any status" options={av.options('enrollment_status')} /></label>
      </div>

      {!rows.isLoading && list.length === 0 && (
        <Notice>No one matches these filters. <Link to="/enroll" className="font-semibold underline">Enroll someone</Link> or clear a filter.</Notice>
      )}

      {/* Phones: one card per person. Laptops: a table. */}
      <ul className="space-y-2 sm:hidden">
        {list.slice(0, 200).map(r => (
          <li key={r.id}>
            <Link to={`/participant/${r.person.id}`} className="block rounded-lg border border-line bg-white p-3">
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold">{r.person.person_pii?.full_name ?? 'Unnamed'}</span>
                <StatusBadge value={r.status} label={av.label('enrollment_status', r.status)} />
              </div>
              <p className="mt-1 text-[13px] text-ink-soft">{r.person.external_id ?? 'No ID'} · Grade {r.grade} · {siteName.get(r.person.site_id ?? '') ?? ''}</p>
            </Link>
          </li>
        ))}
      </ul>

      <div className="hidden overflow-x-auto rounded-lg border border-line bg-white sm:block">
        <table className="w-full text-left text-[15px]">
          <thead className="border-b border-line text-[13px] text-ink-soft">
            <tr><th className="px-3 py-2 font-medium">Name</th><th className="px-3 py-2 font-medium">ID</th><th className="px-3 py-2 font-medium">Gender</th>
              <th className="px-3 py-2 font-medium">School</th><th className="px-3 py-2 font-medium">Grade</th><th className="px-3 py-2 font-medium">Enrolled</th><th className="px-3 py-2 font-medium">Status</th></tr>
          </thead>
          <tbody>
            {list.slice(0, 500).map(r => (
              <tr key={r.id} className="border-b border-line last:border-0 hover:bg-paper">
                <td className="px-3 py-2"><Link to={`/participant/${r.person.id}`} className="font-medium text-forest underline-offset-2 hover:underline">{r.person.person_pii?.full_name ?? 'Unnamed'}</Link></td>
                <td className="px-3 py-2 tabular-nums text-ink-soft">{r.person.external_id ?? '—'}</td>
                <td className="px-3 py-2">{av.label('gender', r.person.gender)}</td>
                <td className="px-3 py-2">{siteName.get(r.person.site_id ?? '') ?? '—'}</td>
                <td className="px-3 py-2 tabular-nums">{r.grade}</td>
                <td className="px-3 py-2 tabular-nums">{fmtDate(r.enrolled_on)}</td>
                <td className="px-3 py-2"><StatusBadge value={r.status} label={av.label('enrollment_status', r.status)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {list.length > 500 && <p className="text-[13px] text-ink-soft">Showing 500 of {list.length}. Search or filter to narrow the list.</p>}
    </div>
  )
}
