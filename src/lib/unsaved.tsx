import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { useBlocker } from 'react-router-dom'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/shadcn/dialog'
import { Button } from '../components/ui'
import { useT } from './i18n'

/**
 * Warns before someone leaves a page with changes they haven't saved: in-app links, the back button, and closing or
 * reloading the tab. Every form on the page reports whether it has unsaved changes to one guard (React Router allows a
 * single navigation blocker), so a page with several editors, like Admin, still asks once.
 */
type Entry = { dirty: boolean; allowed: boolean }
const Ctx = createContext<{ set: (id: string, e: Entry | null) => void } | null>(null)

export function UnsavedProvider({ children }: { children: ReactNode }) {
  const t = useT()
  const entries = useRef(new Map<string, Entry>())
  const [, bump] = useState(0)
  const anyDirty = () => [...entries.current.values()].some(e => e.dirty && !e.allowed)
  const set = useCallback((id: string, e: Entry | null) => {
    const before = anyDirty()
    if (e) entries.current.set(id, e); else entries.current.delete(id)
    if (before !== anyDirty()) queueMicrotask(() => bump(n => n + 1))
  }, [])
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    anyDirty() && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search))
  const dirtyNow = anyDirty()
  useEffect(() => {
    if (!dirtyNow) return
    const warn = (e: BeforeUnloadEvent) => { if (anyDirty()) e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirtyNow])
  const value = useMemo(() => ({ set }), [set])
  const leave = () => { entries.current.clear(); blocker.proceed?.() }
  return (
    <Ctx.Provider value={value}>
      {children}
      <Dialog open={blocker.state === 'blocked'} onOpenChange={o => { if (!o && blocker.state === 'blocked') blocker.reset() }}>
        <DialogContent showCloseButton={false} className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('unsaved.title')}</DialogTitle>
            <DialogDescription>{t('unsaved.body')}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:justify-start">
            <Button autoFocus onClick={() => blocker.reset?.()}>{t('unsaved.keep')}</Button>
            <Button variant="quiet" onClick={leave}>{t('unsaved.leave')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Ctx.Provider>
  )
}

/**
 * Report a form's unsaved state to the page guard. Call `allow()` just before navigating away after a successful save
 * (and `allow(false)` if that save failed). `guard` is kept for call sites; the dialog itself lives in UnsavedProvider.
 */
export function useUnsavedChanges(dirty: boolean) {
  const ctx = useContext(Ctx)
  const id = useId()
  const allowed = useRef(false)
  // Once the form is clean again (saved and reloaded), the next change should be guarded again.
  if (!dirty) allowed.current = false
  // Report synchronously during render too, so a save that navigates straight away isn't stopped by a stale value.
  ctx?.set(id, { dirty, allowed: allowed.current })
  useEffect(() => () => ctx?.set(id, null), [ctx, id])
  const allow = useCallback((on = true) => { allowed.current = on; ctx?.set(id, { dirty, allowed: on }) }, [ctx, id, dirty])
  return { guard: null as ReactNode, allow }
}

/**
 * The same guard for a form whose fields aren't in one state object: spread `bind` on the form's outer element and it
 * notices typing, choosing, ticking and picking from a lookup (lookup lists open in a portal, but React events still
 * bubble to the form). Call `saved()` after a successful save, before any navigation.
 */
export function useUnsavedForm(enabled = true) {
  const [dirty, setDirty] = useState(false)
  const { guard, allow } = useUnsavedChanges(enabled && dirty)
  const touch = () => { if (enabled) { allow(false); setDirty(true) } }
  const bind = {
    onInput: touch,
    onClick: (e: React.MouseEvent) => { if ((e.target as Element).closest?.('[cmdk-item], [role=radio], [role=checkbox]')) touch() },
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' && (e.target as Element).closest?.('[cmdk-root]')) touch() },
  }
  const saved = () => { allow(); setDirty(false) }
  return { bind, guard, saved, dirty }
}
