import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useT } from '../lib/i18n'
import { Button } from './ui'

/**
 * Shared tools for every long list in the app, whether it's a table, a set of phone cards or a form like the
 * attendance roster: page through it, and see which filters are narrowing it.
 */

export const PAGE_SIZES = [50, 100, 200] as const
/** Lists up to this long show everything on one page; longer ones get pages. */
export const PAGE_THRESHOLD = 50

const readSize = (key: string) => { try { const n = Number(localStorage.getItem(`ids.pageSize.${key}`)); return (PAGE_SIZES as readonly number[]).includes(n) ? n : PAGE_SIZES[0] } catch { return PAGE_SIZES[0] } }

/**
 * Pages over `rows` once there are more than 50. `key` names the list, so each list remembers its own rows-per-page
 * choice on this device; any change in `resetOn` (the filters, say) goes back to page 1.
 */
export function usePaged<T>(rows: T[], key: string, resetOn?: unknown) {
  const [size, setSizeRaw] = useState(() => readSize(key))
  const [page, setPage] = useState(1)
  const top = useRef<HTMLDivElement>(null)
  const reset = JSON.stringify(resetOn ?? null)
  useEffect(() => setPage(1), [reset])
  const pages = Math.max(1, Math.ceil(rows.length / size))
  const current = Math.min(page, pages)
  const on = rows.length > PAGE_THRESHOLD
  const pageRows = useMemo(() => on ? rows.slice((current - 1) * size, current * size) : rows, [rows, on, current, size])
  const go = (p: number) => { setPage(p); top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }
  const setSize = (n: number) => { setSizeRaw(n); setPage(1); try { localStorage.setItem(`ids.pageSize.${key}`, String(n)) } catch { /* storage unavailable */ } }
  const pager = on ? <Pager page={current} pages={pages} size={size} total={rows.length} onPage={go} onSize={setSize} /> : null
  /** Put `anchor` just above the list so changing page brings its top into view. */
  const anchor = <div ref={top} className="scroll-mt-[calc(var(--app-header,0px)+16px)]" aria-hidden />
  return { pageRows, pager, anchor, page: current, size }
}

function Pager({ page, pages, size, total, onPage, onSize }: { page: number; pages: number; size: number; total: number; onPage: (p: number) => void; onSize: (n: number) => void }) {
  const t = useT()
  const from = (page - 1) * size + 1, to = Math.min(total, page * size)
  return (
    <nav aria-label={t('page.nav')} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2 text-[14px]">
      <p className="mr-auto tabular-nums text-ink-soft" aria-live="polite">{t('page.range', { from, to, total })}</p>
      <label className="flex items-center gap-2">
        <span className="text-ink-soft">{t('page.perPage')}</span>
        <select value={size} onChange={e => onSize(Number(e.target.value))}
          className="min-h-11 rounded-md border border-line bg-white px-2 text-[15px] outline-none focus-visible:ring-[3px] focus-visible:ring-forest/20">
          {PAGE_SIZES.map(n => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <div className="flex items-center gap-2">
        <Button variant="quiet" className="px-3" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={t('page.prev')}><ChevronLeft aria-hidden className="size-4" /></Button>
        <span className="tabular-nums">{t('page.of', { page, pages })}</span>
        <Button variant="quiet" className="px-3" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label={t('page.next')}><ChevronRight aria-hidden className="size-4" /></Button>
      </div>
    </nav>
  )
}

export type Chip = { label: string; onRemove: () => void }

/** "Showing 12 of 40", one removable chip per active filter, and Reset all. */
export function FilterSummary({ shown, total, chips, onReset, children }: { shown: number; total: number; chips: Chip[]; onReset: () => void; children?: ReactNode }) {
  const t = useT()
  return (
    <div className="flex flex-wrap items-center gap-2 text-[14px]">
      <p className="tabular-nums text-ink-soft" aria-live="polite">{t('list.shown', { n: shown, total })}</p>
      {chips.map(c => (
        <button key={c.label} type="button" onClick={c.onRemove} aria-label={t('filter.remove', { f: c.label })}
          className="inline-flex min-h-9 items-center gap-1 rounded-full border border-forest/30 bg-forest/5 py-1 pl-3 pr-2 text-forest outline-none hover:bg-forest/10 focus-visible:ring-[3px] focus-visible:ring-forest/30">
          {c.label}<X aria-hidden className="size-3.5" />
        </button>
      ))}
      {chips.length > 0 && <Button variant="link" onClick={onReset}>{t('filter.resetAll')}</Button>}
      {children}
    </div>
  )
}
