import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type TextareaHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import { ChevronDown } from 'lucide-react'
import type { Option } from '../lib/data'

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

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>((p, ref) =>
  <textarea ref={ref} rows={3} {...p} className={cx(control, 'py-2 leading-snug', p.className)} />)

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>((p, ref) =>
  <input ref={ref} {...p} className={cx(control, p.className)} />)

/**
 * Dropdown in the style of shadcn/ui's Native Select: the phone's own picker (best on Android and with screen readers),
 * with a chevron that sits inside the field. tone="dark" is for the green header.
 */
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { options: Option[]; placeholder?: string; tone?: 'light' | 'dark'; density?: 'md' | 'sm' }>(
  ({ options, placeholder, tone = 'light', density = 'md', className, ...p }, ref) => (
    <div className={cx('relative', p.disabled && 'opacity-60', className)}>
      <select ref={ref} {...p} className={cx(
        'block w-full appearance-none rounded-md border pl-3 pr-9 text-[15px] outline-none transition-[color,box-shadow]',
        'focus-visible:ring-[3px] aria-[invalid=true]:border-alert disabled:cursor-not-allowed',
        density === 'sm' ? 'min-h-9 text-[14px]' : 'min-h-11',
        tone === 'dark' ? 'border-white/25 bg-forest-dark text-white focus-visible:ring-marigold/60' : 'border-line bg-white text-ink focus-visible:border-forest focus-visible:ring-forest/20')}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ChevronDown aria-hidden className={cx('pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2', tone === 'dark' ? 'text-white/80' : 'text-ink-soft')} />
    </div>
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

/**
 * A row of large tap targets that behaves as one radio group (arrow keys move, one tab stop).
 * Used for attendance marks and question scores, where a dropdown would cost an extra tap per row.
 */
export function Segmented({ name, label, options, value, onChange, disabled, columns }: {
  name: string; label: string; options: Option[]; value: string | null; onChange: (v: string) => void; disabled?: boolean; columns?: number
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${columns ?? options.length}, minmax(0, 1fr))` }}>
      {options.map(o => {
        const on = o.value === value
        return (
          <label key={o.value} className={cx(
            'relative flex min-h-11 min-w-11 cursor-pointer select-none items-center justify-center rounded-md border px-1.5 text-center text-[14px] font-medium leading-tight',
            'has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-forest/30',
            on ? 'border-forest bg-forest text-white' : 'border-line bg-white text-ink hover:bg-paper',
            disabled && 'cursor-not-allowed opacity-60')}>
            <input type="radio" name={name} value={o.value} checked={on} disabled={disabled} onChange={() => onChange(o.value)} className="sr-only" />
            {o.label}
          </label>
        )
      })}
    </div>
  )
}

const toneMore: Record<string, string> = {
  held: 'bg-[#dcefe6] text-forest-dark', planned: 'bg-[#e4e8f5] text-[#2b3a67]', cancelled: 'bg-alert-soft text-alert', rescheduled: 'bg-marigold-soft text-[#7a5200]',
  open: 'bg-[#dcefe6] text-forest-dark', closed: 'bg-[#eceeed] text-ink-soft',
  proficient: 'bg-[#dcefe6] text-forest-dark', developing: 'bg-marigold-soft text-[#7a5200]', beginner: 'bg-alert-soft text-alert',
  completed: 'bg-[#dcefe6] text-forest-dark', in_progress: 'bg-marigold-soft text-[#7a5200]',
  risk_high: 'bg-alert-soft text-alert', risk_medium: 'bg-marigold-soft text-[#7a5200]', risk_low: 'bg-[#eceeed] text-ink-soft',
  escalated: 'bg-alert-soft text-alert', draft: 'bg-[#eceeed] text-ink-soft', submitted: 'bg-[#e4e8f5] text-[#2b3a67]', verified: 'bg-[#dcefe6] text-forest-dark', rejected: 'bg-alert-soft text-alert',
}
export function Badge({ value, label }: { value: string; label: string }) {
  return <span className={cx('inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[13px] font-medium', toneMore[value] ?? tone[value] ?? tone.inactive)}>{label}</span>
}

/** Share of a total as a thin bar with the numbers beside it; the numbers carry the meaning, the bar is a glance. */
export function Progress({ done, total, label }: { done: number; total: number; label: string }) {
  const pct = total ? Math.round((done / total) * 100) : 0
  return (
    <div>
      <div className="mb-1 flex justify-between text-[14px]"><span>{label}</span><span className="tabular-nums text-ink-soft">{done} / {total} ({pct}%)</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-[#e6ebe8]" aria-hidden><div className="h-full rounded-full bg-forest" style={{ width: `${pct}%` }} /></div>
    </div>
  )
}
