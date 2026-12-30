import { Lookup } from '../components/Lookup'
import { FilterSummary, usePaged } from '../components/ListTools'
import { RecordPanel, useRecordPanel } from '../components/RecordPanel'
import { Participant } from './Participant'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  columnFilteringFeature, createColumnHelper, createFilteredRowModel, createSortedRowModel, filterFn_equalsString, filterFn_includesString,
  functionalUpdate, rowSortingFeature, sortFn_alphanumeric, sortFn_text, tableFeatures, useTable,
  type ColumnFiltersState, type SortingState,
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight } from 'lucide-react'
import { useSession } from '../lib/session'
import { fmtDate, useAllowedValues, useEnrollments, useSetup } from '../lib/data'
import { useLang } from '../lib/lang'
import { useT } from '../lib/i18n'
import { Badge, ButtonLink, Field, Notice, SearchInput, Select } from '../components/ui'

/** One flat row per enrollment, so every column sorts and filters on a plain value. */
type Row = { id: string; personId: string; name: string; externalId: string; gender: string; siteId: string; school: string; grade: string; enrolledOn: string; status: string }

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, text: sortFn_text },
  columnFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  filterFns: { includesString: filterFn_includesString, equalsString: filterFn_equalsString },
})
const helper = createColumnHelper<typeof features, Row>()
const columns = helper.columns([
  helper.accessor('name', { sortFn: 'text', filterFn: (row, _id, v: string) => { const q = String(v).trim().toLowerCase(); return row.original.name.toLowerCase().includes(q) || row.original.externalId.toLowerCase().includes(q) } }),
  helper.accessor('externalId', { sortFn: 'alphanumeric', filterFn: 'includesString' }),
  helper.accessor('gender', { sortFn: 'text', filterFn: 'equalsString' }),
  helper.accessor('siteId', { sortFn: (a, b) => a.original.school.localeCompare(b.original.school), filterFn: 'equalsString' }),
  helper.accessor('grade', { sortFn: 'alphanumeric', filterFn: 'equalsString' }),
  helper.accessor('enrolledOn', { sortFn: 'text', sortUndefined: 'last' }),
  helper.accessor('status', { sortFn: 'text', filterFn: 'equalsString' }),
])
const HEAD: Record<string, string> = { name: 'col.name', externalId: 'col.id', gender: 'col.gender', siteId: 'col.school', grade: 'col.grade', enrolledOn: 'col.enrolled', status: 'col.status' }
const EMPTY: Row[] = []

export function Participants() {
  const { appUser } = useSession()
  const { lang } = useLang()
  const t = useT()
  const setup = useSetup(appUser?.client_id)
  const [yearId, setYearId] = useState<string>('')
  const year = yearId || setup.data?.currentYear?.id || ''
  const rows = useEnrollments(appUser?.client_id, year)
  const av = useAllowedValues(['gender', 'enrollment_status'], lang)
  const [sorting, setSorting] = useState<SortingState>([{ id: 'enrolledOn', desc: true }])
  const [filters, setFilters] = useState<ColumnFiltersState>([])

  const siteName = useMemo(() => new Map((setup.data?.sites ?? []).map(s => [s.id, s.name])), [setup.data])
  const data = useMemo(() => rows.data ? rows.data.map((r): Row => ({
    id: r.id, personId: r.person.id, name: r.person.person_pii?.full_name ?? '', externalId: r.person.external_id ?? '', gender: r.person.gender ?? '',
    siteId: r.person.site_id ?? '', school: siteName.get(r.person.site_id ?? '') ?? '', grade: r.grade ?? '', enrolledOn: r.enrolled_on ?? '', status: r.status,
  })) : EMPTY, [rows.data, siteName])

  const table = useTable({
    features, columns, data,
    state: { sorting, columnFilters: filters },
    onSortingChange: u => setSorting(s => functionalUpdate(u, s)),
    onColumnFiltersChange: u => setFilters(f => functionalUpdate(u, f)),
  })
  const list = table.getRowModel().rows.map(r => r.original)
  const { pageRows, pager, anchor } = usePaged(list, 'participants', [filters, sorting, year])
  const panel = useRecordPanel()

  const filterOf = (id: string) => (filters.find(f => f.id === id)?.value as string | undefined) ?? ''
  const setFilter = (id: string, value: string) => setFilters(f => [...f.filter(x => x.id !== id), ...(value ? [{ id, value }] : [])])
  const grades = useMemo(() => [...new Set(data.map(r => r.grade).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [data])
  const active = data.filter(r => r.status === 'active').length
  const schools = useMemo(() => (setup.data?.sites ?? []).map(s => ({ value: s.id, label: s.name })), [setup.data])
  const sortKey = sorting[0] ? `${sorting[0].id}:${sorting[0].desc ? 'desc' : 'asc'}` : ''
  const SORTS = ['enrolledOn:desc', 'enrolledOn:asc', 'name:asc', 'name:desc', 'externalId:asc', 'siteId:asc', 'grade:asc', 'status:asc']
  const sortLabel = (k: string) => { const [id, d] = k.split(':'); return t(d === 'desc' ? 'list.sortDesc' : 'list.sortAsc', { col: t(HEAD[id]) }) }

  if (setup.error || rows.error) return <Notice kind="error">{t('list.loadError', { msg: (setup.error ?? rows.error)?.message ?? '' })}</Notice>

  const head = (id: string, className = 'px-3') => {
    const col = table.getColumn(id)!
    const dir = col.getIsSorted()
    const Icon = dir === 'asc' ? ArrowUp : dir === 'desc' ? ArrowDown : ArrowUpDown
    return (
      <th scope="col" aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'} className={`${className} py-1 font-medium`}>
        {/* The whole header is the sort button; the arrow shows which way the list is sorted. */}
        <button type="button" onClick={col.getToggleSortingHandler()} className="-mx-1 inline-flex min-h-9 items-center gap-1 rounded-md px-1 outline-none hover:text-ink focus-visible:ring-[3px] focus-visible:ring-forest/30"
          aria-label={t('list.sortBy', { col: t(HEAD[id]) })}>
          {t(HEAD[id])}<Icon aria-hidden className={`size-3.5 ${dir ? 'text-forest' : 'opacity-40'}`} />
        </button>
      </th>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('list.title')}</h1>
          <p className="text-ink-soft">{rows.isLoading ? t('common.loading') : t('list.count', { active, total: data.length })}</p>
        </div>
        <ButtonLink to="/enroll">{t('nav.enroll')}</ButtonLink>
      </div>

      {/* One filter card, as on every other list */}
      <div className="grid gap-3 rounded-lg border border-line bg-white p-3 sm:grid-cols-2 lg:grid-cols-6">
        <div className="sm:col-span-2"><Field label={t('cas.search')}><SearchInput placeholder={t('list.searchNameId')} value={filterOf('name')} onChange={e => setFilter('name', e.target.value)} /></Field></div>
        <Field label={t('list.year')}><Lookup label={t('list.year')} value={year ?? ''} onChange={setYearId} options={(setup.data?.years ?? []).map(y => ({ value: y.id, label: y.name }))} /></Field>
        <Field label={t('f.site')}><Lookup label={t('f.site')} allLabel={t('list.allSchools')} options={schools} value={filterOf('siteId')} onChange={v => setFilter('siteId', v)} /></Field>
        <Field label={t('col.grade')}><Select placeholder={t('list.allGrades')} options={grades.map(g => ({ value: g, label: t('common.grade', { g }) }))} value={filterOf('grade')} onChange={e => setFilter('grade', e.target.value)} /></Field>
        <Field label={t('col.status')}><Select placeholder={t('list.anyStatus')} options={av.options('enrollment_status')} value={filterOf('status')} onChange={e => setFilter('status', e.target.value)} /></Field>
        <div className="sm:hidden"><Field label={t('list.sort')}><Select value={sortKey} options={SORTS.map(k => ({ value: k, label: sortLabel(k) }))}
          onChange={e => { const [id, d] = e.target.value.split(':'); setSorting([{ id, desc: d === 'desc' }]) }} /></Field></div>
      </div>

      <FilterSummary shown={list.length} total={data.length} onReset={() => setFilters([])} chips={filters.map(f => {
        const v = String(f.value)
        const shownValue = f.id === 'siteId' ? siteName.get(v) ?? v : f.id === 'gender' ? av.label('gender', v) : f.id === 'status' ? av.label('enrollment_status', v) : f.id === 'grade' ? t('common.grade', { g: v }) : v
        return { label: `${f.id === 'name' ? t('cas.search') : t(HEAD[f.id])}: ${shownValue}`, onRemove: () => setFilter(f.id, '') }
      })} />
      {anchor}

      {!rows.isLoading && list.length === 0 && (
        data.length ? <Notice>{t('list.noneMatch')}</Notice>
          : <Notice>{t('list.none')} <Link to="/enroll" className="font-semibold underline">{t('nav.enroll')}</Link> {t('list.noneAction')}</Notice>
      )}

      {list.length > 0 && <>
        <ul className="space-y-2 sm:hidden">
          {pageRows.map(r => (
            <li key={r.id}>
              <Link to={`/participant/${r.personId}`} onClick={panel.openOnWide(r.personId)} className="block rounded-lg border border-line bg-white p-3">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium">{r.name || t('common.unnamed')}</span>
                  <span className="flex items-center gap-2"><Badge value={r.status} label={av.label('enrollment_status', r.status)} /><ChevronRight aria-hidden className="size-5 text-ink-soft" /></span>
                </div>
                <p className="mt-1 text-[13px] text-ink-soft">{r.externalId || t('list.noId')} · {t('common.grade', { g: r.grade })} · {r.school}</p>
              </Link>
            </li>
          ))}
        </ul>

        <div className="hidden overflow-x-auto rounded-lg border border-line bg-white sm:block lg:overflow-clip">
          <table className="w-full min-w-[40rem] text-left text-[15px]">
            <thead className="sticky top-[var(--app-header,0px)] z-10 border-b border-line bg-paper text-[14px] text-ink-soft">
              <tr>
                {head('name', 'px-4')}{head('gender')}{head('siteId')}{head('grade')}{head('enrolledOn')}{head('status')}
                <th scope="col" className="w-10"><span className="sr-only">{t('common.view')}</span></th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map(r => (
                <tr key={r.id} className="relative border-b border-line last:border-0 hover:bg-paper">
                  <td className="px-4 py-3">
                    {/* The name is the row's one link; it stretches over the whole row, so anywhere on the row opens the person. */}
                    <Link to={`/participant/${r.personId}`} onClick={panel.openOnWide(r.personId)} className="block font-medium after:absolute after:inset-0">{r.name || t('common.unnamed')}</Link>
                    <span className="block text-[13px] tabular-nums text-ink-soft">{r.externalId || t('list.noId')}</span>
                  </td>
                  <td className="px-3 py-3">{av.label('gender', r.gender)}</td>
                  <td className="whitespace-nowrap px-3 py-3">{r.school || '—'}</td>
                  <td className="px-3 py-3 tabular-nums">{r.grade}</td>
                  <td className="whitespace-nowrap px-3 py-3 tabular-nums">{fmtDate(r.enrolledOn || null)}</td>
                  <td className="whitespace-nowrap px-3 py-3"><Badge value={r.status} label={av.label('enrollment_status', r.status)} /></td>
                  <td className="pr-3"><ChevronRight aria-hidden className="size-5 text-ink-soft" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>}
      {pager}
      <RecordPanel open={!!panel.open} onClose={() => panel.show(null)} title={t('panel.participant')}>
        {panel.open && <Participant key={panel.open} personId={panel.open} inPanel />}
      </RecordPanel>
    </div>
  )
}
