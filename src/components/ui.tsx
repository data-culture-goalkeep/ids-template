import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import type { Option } from '../lib/data'

/** Pencil icon for edit links; decorative, so the link carries the label. */
export function EditIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
}

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

export function Button({ variant = 'primary', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'quiet' | 'danger' }) {
  return <button {...p} className={cx(
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-[15px] font-semibold disabled:opacity-50',
    variant === 'primary' && 'bg-forest text-white hover:bg-forest-dark',
    variant === 'quiet' && 'border border-line bg-white text-ink hover:bg-paper',
    variant === 'danger' && 'border border-alert text-alert hover:bg-alert-soft',
    className)} />
}

export function Field({ label, error, hint, required, children }: { label: string; error?: string; hint?: string; required?: boolean; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}{required && <span className="text-alert" aria-hidden> *</span>}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-[13px] text-ink-soft">{hint}</span>}
      {error && <span role="alert" className="mt-1 block text-[13px] text-alert">{error}</span>}
    </label>
  )
}

const control = 'block w-full min-h-11 rounded-md border border-line bg-white px-3 text-[15px] aria-[invalid=true]:border-alert'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>((p, ref) =>
  <input ref={ref} {...p} className={cx(control, p.className)} />)

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { options: Option[]; placeholder?: string }>(
  ({ options, placeholder, ...p }, ref) => (
    <select ref={ref} {...p} className={cx(control, p.className)}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  ))

const tone: Record<string, string> = {
  active: 'bg-[#dcefe6] text-forest-dark', completed: 'bg-[#e4e8f5] text-[#2b3a67]',
  dropped_out: 'bg-alert-soft text-alert', transferred: 'bg-marigold-soft text-[#7a5200]', inactive: 'bg-[#eceeed] text-ink-soft',
}
export function StatusBadge({ value, label }: { value: string; label: string }) {
  return <span className={cx('inline-block rounded-full px-2.5 py-0.5 text-[13px] font-medium', tone[value] ?? tone.inactive)}>{label}</span>
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-line bg-white p-4 sm:p-5">
      <h2 className="mb-4 text-base font-semibold">{title}</h2>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  )
}

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'error' | 'success'; children: ReactNode }) {
  return <div role={kind === 'error' ? 'alert' : 'status'} className={cx('rounded-md px-4 py-3 text-[15px]',
    kind === 'error' && 'bg-alert-soft text-alert', kind === 'success' && 'bg-[#dcefe6] text-forest-dark', kind === 'info' && 'bg-marigold-soft text-ink')}>{children}</div>
}
