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
import { Badge, Input, Notice, SearchInput, Select } from '../components/ui'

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
  helper.accessor('name', { sortFn: 'text', filterFn: 'includesString' }),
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

  const filterControl = (id: string) => {
    const label = t('list.filterBy', { col: t(HEAD[id]) })
    if (id === 'name' || id === 'externalId') return <Input aria-label={label} placeholder={t('list.filter')} className="min-h-9 text-[14px] font-normal" value={filterOf(id)} onChange={e => setFilter(id, e.target.value)} />
    // School points to another record, so it is a searchable lookup; the rest are fixed lists, so dropdowns.
    if (id === 'siteId') return <Lookup compact label={label} allLabel={t('list.all')} options={schools} value={filterOf(id)} onChange={v => setFilter(id, v)} />
    const options = id === 'gender' ? av.options('gender') : id === 'status' ? av.options('enrollment_status')
      : id === 'grade' ? grades.map(g => ({ value: g, label: g })) : null
    return options && <Select aria-label={label} density="sm" className="font-normal" placeholder={t('list.all')} options={options} value={filterOf(id)} onChange={e => setFilter(id, e.target.value)} />
  }

  if (setup.error || rows.error) return <Notice kind="error">{t('list.loadError', { msg: (setup.error ?? rows.error)?.message ?? '' })}</Notice>

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('list.title')}</h1>
          <p className="text-ink-soft">{rows.isLoading ? t('common.loading') : t('list.count', { active, total: data.length })}</p>
        </div>
        <label className="w-44 text-sm">
          <span className="mb-1 block font-medium">{t('list.year')}</span>
          <Lookup label={t('list.year')} value={year ?? ''} onChange={setYearId} options={(setup.data?.years ?? []).map(y => ({ value: y.id, label: y.name }))} />
        </label>
      </div>

      {/* Phones: filters above the cards. Laptops: sort and filter from the column headers. */}
      <div className="grid gap-2 rounded-lg border border-line bg-white p-3 sm:hidden">
        <SearchInput aria-label={t('list.search')} placeholder={t('list.search')} value={filterOf('name')} onChange={e => setFilter('name', e.target.value)} />
        <Lookup label={t('f.site')} allLabel={t('list.allSchools')} options={schools} value={filterOf('siteId')} onChange={v => setFilter('siteId', v)} />
        <div className="grid grid-cols-2 gap-2">
          <Select aria-label={t('col.grade')} placeholder={t('list.allGrades')} options={grades.map(g => ({ value: g, label: t('common.grade', { g }) }))} value={filterOf('grade')} onChange={e => setFilter('grade', e.target.value)} />
          <Select aria-label={t('col.status')} placeholder={t('list.anyStatus')} options={av.options('enrollment_status')} value={filterOf('status')} onChange={e => setFilter('status', e.target.value)} />
        </div>
      </div>

      {filters.length > 0 && (
        <FilterSummary shown={list.length} total={data.length} onReset={() => setFilters([])} chips={filters.map(f => {
          const v = String(f.value)
          const shownValue = f.id === 'siteId' ? siteName.get(v) ?? v : f.id === 'gender' ? av.label('gender', v) : f.id === 'status' ? av.label('enrollment_status', v) : v
          return { label: `${t(HEAD[f.id])}: ${shownValue}`, onRemove: () => setFilter(f.id, '') }
        })} />
      )}
      {anchor}

      {!rows.isLoading && list.length === 0 && (
        <Notice>{t('list.none')} <Link to="/enroll" className="font-semibold underline">{t('nav.enroll')}</Link> {t('list.noneAction')}</Notice>
      )}

      <ul className="space-y-2 sm:hidden">
        {pageRows.map(r => (
          <li key={r.id}>
            <Link to={`/participant/${r.personId}`} onClick={panel.openOnWide(r.personId)} className="block rounded-lg border border-line bg-white p-3">
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold">{r.name || t('common.unnamed')}</span>
                <span className="flex items-center gap-2"><Badge value={r.status} label={av.label('enrollment_status', r.status)} /><ChevronRight aria-hidden className="size-5 text-ink-soft" /></span>
              </div>
              <p className="mt-1 text-[13px] text-ink-soft">{r.externalId || t('list.noId')} · {t('common.grade', { g: r.grade })} · {r.school}</p>
            </Link>
          </li>
        ))}
      </ul>

      <div className="hidden overflow-x-auto rounded-lg border border-line bg-white sm:block lg:overflow-clip">
        <table className="w-full text-left text-[15px]">
          <thead className="sticky top-0 z-10 border-b border-line bg-white text-[13px] text-ink-soft">
            <tr>
              {table.getHeaderGroups()[0].headers.map(h => {
                const dir = h.column.getIsSorted()
                const Icon = dir === 'asc' ? ArrowUp : dir === 'desc' ? ArrowDown : ArrowUpDown
                return (
                  <th key={h.id} scope="col" aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'} className="px-2 pt-2 align-bottom font-medium">
                    <button onClick={h.column.getToggleSortingHandler()} className="inline-flex min-h-9 items-center gap-1 rounded-md px-1 hover:bg-paper hover:text-ink"
                      aria-label={t('list.sortBy', { col: t(HEAD[h.id]) })}>
                      {t(HEAD[h.id])}<Icon aria-hidden className={`size-3.5 ${dir ? 'text-forest' : 'opacity-50'}`} />
                    </button>
                  </th>
                )
              })}
              <th scope="col" className="w-10"><span className="sr-only">{t('common.view')}</span></th>
            </tr>
            <tr>
              {table.getHeaderGroups()[0].headers.map(h => <th key={h.id} className="px-2 pb-2 pt-1 font-normal">{filterControl(h.id)}</th>)}
              <th />
            </tr>
          </thead>
          <tbody>
            {pageRows.map(r => (
              <tr key={r.id} className="relative border-b border-line last:border-0 hover:bg-paper">
                {/* The name is the row's one link; it stretches over the whole row, so anywhere on the row opens the person. */}
                <td className="px-3 py-2"><Link to={`/participant/${r.personId}`} onClick={panel.openOnWide(r.personId)} className="font-medium text-forest underline-offset-2 after:absolute after:inset-0 hover:underline">{r.name || t('common.unnamed')}</Link></td>
                <td className="px-3 py-2 tabular-nums text-ink-soft">{r.externalId || '—'}</td>
                <td className="px-3 py-2">{av.label('gender', r.gender)}</td>
                <td className="whitespace-nowrap px-3 py-2">{r.school || '—'}</td>
                <td className="px-3 py-2 tabular-nums">{r.grade}</td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums">{fmtDate(r.enrolledOn || null)}</td>
                <td className="whitespace-nowrap px-3 py-2"><Badge value={r.status} label={av.label('enrollment_status', r.status)} /></td>
                <td className="pr-3"><ChevronRight aria-hidden className="size-5 text-ink-soft" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pager}
      <RecordPanel open={!!panel.open} onClose={() => panel.show(null)} title={t('panel.participant')}>
        {panel.open && <Participant key={panel.open} personId={panel.open} inPanel />}
      </RecordPanel>
    </div>
  )
}
