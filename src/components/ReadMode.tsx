import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Pencil } from 'lucide-react'
import { Button } from './ui'
import { useT } from '../lib/i18n'

/**
 * A saved record opens for reading: its fields show as plain text, so a look-up can't change anything by accident.
 * Edit turns the same fields into a form with Save; Cancel puts back what was saved and returns to reading.
 * New records start in editing. People without edit rights never see the Edit button.
 */
export function useReadMode(isNew: boolean) {
  const [editing, setEditing] = useState(isNew)
  const root = useRef<HTMLDivElement>(null)
  const edit = () => {
    setEditing(true)
    // Move focus into the form, to its first field, once it's enabled.
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>('fieldset input:not([type=hidden]), fieldset select, fieldset textarea, fieldset button[role=combobox]')?.focus())
  }
  // While reading, an empty field shows a dash, so "nothing recorded" doesn't look like a missing field.
  useEffect(() => {
    const el = root.current; if (!el) return
    const mark = () => el.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('fieldset input:not([type=checkbox]):not([type=radio]):not([type=hidden]), fieldset textarea').forEach(c => {
      if (!editing && !c.value && !c.getAttribute('placeholder')) { c.setAttribute('placeholder', '—'); c.dataset.rmPh = '' }
      else if ((editing || c.value) && c.dataset.rmPh !== undefined) { c.removeAttribute('placeholder'); delete c.dataset.rmPh }
    })
    const id = requestAnimationFrame(mark)
    return () => cancelAnimationFrame(id)
  }, [editing])
  return { editing, edit, view: () => setEditing(false), root }
}

/** Wraps a form: in read mode its disabled fields are styled as text (see [data-readmode] in index.css). */
export function ReadModeArea({ reading, rootRef, children, className }: { reading: boolean; rootRef: React.RefObject<HTMLDivElement | null>; children: ReactNode; className?: string }) {
  return <div ref={rootRef} data-readmode={reading ? '' : undefined} className={className}>{children}</div>
}

/** The Edit button, shown beside a record's title while reading. */
export function EditButton({ show, onEdit }: { show: boolean; onEdit: () => void }) {
  const t = useT()
  if (!show) return null
  return <Button type="button" data-edit onClick={onEdit} className="shrink-0"><Pencil aria-hidden className="size-4" />{t('read.edit')}</Button>
}
