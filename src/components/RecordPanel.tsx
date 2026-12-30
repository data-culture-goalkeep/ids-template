import { useCallback, type MouseEvent, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/shadcn/sheet'
import { useT } from '../lib/i18n'

const WIDE = '(min-width: 1024px)'

/**
 * On laptops, a record opened from a list slides in from the right, over the list, so its peers and filters stay in
 * view. On phones, and for a new tab or a copied link, the same link opens the record's own page. The open record lives
 * in the address (?open=<id>), so the back button closes the panel and a reload keeps it.
 */
export function useRecordPanel() {
  const [params, setParams] = useSearchParams()
  const open = params.get('open')
  const show = useCallback((id: string | null) => setParams(p => {
    const n = new URLSearchParams(p)
    if (id) n.set('open', id); else n.delete('open')
    return n
  }), [setParams])
  /** onClick for a row's link: opens the panel on wide screens, otherwise lets the link go to the full page. */
  const openOnWide = (id: string) => (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0 || !window.matchMedia(WIDE).matches) return
    e.preventDefault()
    show(id)
  }
  return { open, show, openOnWide }
}

export function RecordPanel({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const t = useT()
  return (
    <Sheet open={open} onOpenChange={o => { if (!o) onClose() }}>
      <SheetContent side="right" className="w-[min(42rem,92vw)] overflow-y-auto bg-paper p-6 pt-12 sm:max-w-none">
        <SheetTitle className="sr-only">{title}</SheetTitle>
        <SheetDescription className="sr-only">{t('panel.hint')}</SheetDescription>
        {children}
      </SheetContent>
    </Sheet>
  )
}
