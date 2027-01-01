import { cloneElement, forwardRef, isValidElement, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type TextareaHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import { Link, type LinkProps } from 'react-router-dom'
import { useT } from '../lib/i18n'
import { useLang } from '../lib/lang'
import { amountInWords } from '../lib/amountWords'
import { ChevronDown, Check, Info, Search } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from './shadcn/popover'
import type { Option } from '../lib/data'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

type Variant = 'primary' | 'quiet' | 'danger' | 'link'
const buttonClass = (variant: Variant, className?: string) => cx(
  'inline-flex items-center justify-center gap-2 rounded-md text-[15px] outline-none focus-visible:ring-[3px] focus-visible:ring-forest/30 disabled:opacity-50',
  variant !== 'link' && 'min-h-11 px-4 font-semibold',
  variant === 'primary' && 'bg-forest text-white hover:bg-forest-dark',
  variant === 'quiet' && 'border border-line bg-white text-ink hover:bg-paper',
  variant === 'danger' && 'border border-alert text-alert hover:bg-alert-soft',
  // A small text action inside a list or card, e.g. "Log this follow-up"
  variant === 'link' && 'min-h-9 px-0 text-[14px] font-medium text-forest underline underline-offset-2 hover:text-forest-dark',
  className)

/** All buttons in the app. For a button that goes to another page, use ButtonLink rather than a Button inside a Link. */
export function Button({ variant = 'primary', className, type = 'button', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type={type} {...p} className={buttonClass(variant, className)} />
}
/** A link that looks like a button (one element, so it's one tab stop and reads as a link). */
export function ButtonLink({ variant = 'primary', className, ...p }: LinkProps & { variant?: Variant }) {
  return <Link {...p} className={buttonClass(variant, className)} />
}

/** A checkbox with its label beside it; the whole row is the tap target. */
export function Checkbox({ label, className, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label?: ReactNode }) {
  const box = <input type="checkbox" {...p} className={cx('size-5 shrink-0 accent-forest', className)} />
  if (label === undefined) return box
  return <label className={cx('inline-flex min-h-11 items-center gap-2 text-[15px]', p.disabled && 'opacity-60')}>{box}{label}</label>
}

/**
 * A labelled field. `info` adds an (i) button beside the label that opens a short explanation on tap or keyboard,
 * for terms people may not know (not hover-only, so it works on phones).
 */
export function Field({ label, error, hint, required, info, amount, children }: { label: string; error?: string; hint?: string; required?: boolean; info?: string; amount?: string | number | null; children: ReactNode }) {
  const id = useId()
  const { lang } = useLang()
  // For rupee fields: the typed amount in words, so 250000 vs 2500000 is easy to tell apart.
  const words = amount === undefined || error ? null : amountInWords(amount, lang)
  const below = <>
    {words && <span data-amount-words aria-live="polite" className="mt-1 block text-[13px] font-medium text-forest">{words}</span>}
    {hint && !error && <span data-hint className="mt-1 block text-[13px] text-ink-soft">{hint}</span>}
    {error && <span role="alert" className="mt-1 block text-[13px] text-alert">{error}</span>}
  </>
  if (!info) return (
    <label className="block">
      <span data-field-label className="mb-1 block text-sm font-medium">{label}{required && <span data-req className="text-alert" aria-hidden> *</span>}</span>
      {children}{below}
    </label>
  )
  // The (i) button can't sit inside the <label> (it would become the labelled control), so the label points at the control by id.
  const control = isValidElement<{ id?: string }>(children) ? cloneElement(children, { id: children.props.id ?? id }) : children
  return (
    <div className="block">
      <div className="mb-1 flex items-center gap-1">
        <label htmlFor={id} id={`${id}-l`} data-field-label className="text-sm font-medium">{label}{required && <span data-req className="text-alert" aria-hidden> *</span>}</label>
        <InfoTip label={label} text={info} describedBy={`${id}-l`} />
      </div>
      {control}{below}
    </div>
  )
}

/** A small (i) button that opens a plain-language explanation. */
export function InfoTip({ label, text, describedBy }: { label: string; text: string; describedBy?: string }) {
  const t = useT()
  return (
    <Popover>
      <PopoverTrigger type="button" aria-label={t('common.explain')} aria-describedby={describedBy}
        className="inline-flex size-6 items-center justify-center rounded-full text-ink-soft outline-none hover:text-forest focus-visible:ring-[3px] focus-visible:ring-forest/30">
        <Info aria-hidden className="size-4" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 border-line bg-white p-3 text-[14px] leading-snug text-ink">
        <p className="font-medium">{label}</p>
        <p className="mt-1 text-ink-soft">{text}</p>
      </PopoverContent>
    </Popover>
  )
}

const control = 'block w-full min-h-11 rounded-md border border-line bg-white px-3 text-[15px] outline-none transition-[color,box-shadow] focus-visible:border-forest focus-visible:ring-[3px] focus-visible:ring-forest/20 aria-[invalid=true]:border-alert disabled:cursor-not-allowed disabled:opacity-60'

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>((p, ref) =>
  <textarea ref={ref} rows={3} {...p} className={cx(control, 'py-2 leading-snug', p.className)} />)

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>((p, ref) =>
  <input ref={ref} {...p} className={cx(control, p.className)} />)

/** Search box with a magnifier inside it. Put it in a Field so it has a visible label. */
export const SearchInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>>((p, ref) => (
  <div className="relative">
    <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" />
    <input ref={ref} type="search" {...p} className={cx(control, 'pl-9', p.className)} />
  </div>
))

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
  active: 'bg-ok-soft text-ok', completed: 'bg-[#e4e8f5] text-[#2b3a67]',
  dropped_out: 'bg-alert-soft text-alert', transferred: 'bg-marigold-soft text-[#7a5200]', inactive: 'bg-[#eceeed] text-ink-soft',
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
    kind === 'error' && 'bg-alert-soft text-alert', kind === 'success' && 'bg-ok-soft text-ok', kind === 'info' && 'bg-marigold-soft text-ink')}>{children}</div>
}

/** Colors for a chosen option, by value; anything not listed uses the default dark green. */
export const MARK_TONES: Record<string, string> = {
  present: 'border-[#2f7a57] bg-[#d9f0e3] text-[#14482f]', absent: 'border-[#c2463b] bg-[#fbe0dd] text-[#8a1f17]',
  late: 'border-[#b7791f] bg-[#fdf0d3] text-[#6b4405]', excused: 'border-[#5a6b94] bg-[#e4e8f5] text-[#2b3a67]',
}

/**
 * A row of large tap targets that behaves as one radio group (arrow keys move, one tab stop).
 * Used for attendance marks and question scores, where a dropdown would cost an extra tap per row.
 */
export function Segmented({ name, label, options, value, onChange, disabled, columns, tones }: {
  name: string; label: string; options: Option[]; value: string | null; onChange: (v: string) => void; disabled?: boolean; columns?: number
  /** Per-value classes for the chosen option, e.g. a red Absent. The chosen option also gets a tick, so color isn't the only cue. */
  tones?: Record<string, string>
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${columns ?? options.length}, minmax(0, 1fr))` }}>
      {options.map(o => {
        const on = o.value === value
        return (
          <label key={o.value} className={cx(
            'relative flex min-h-11 min-w-11 cursor-pointer select-none items-center justify-center rounded-md border px-1.5 text-center text-[14px] font-medium leading-tight',
            'has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-forest/30',
            on ? (tones?.[o.value] ? cx('border-2', tones[o.value]) : 'border-forest bg-forest text-white') : 'border-line bg-white text-ink hover:bg-paper',
            disabled && 'cursor-not-allowed opacity-60')}>
            <input type="radio" name={name} value={o.value} checked={on} disabled={disabled} onChange={() => onChange(o.value)} className="sr-only" />
            {on && tones?.[o.value] && <Check aria-hidden className="mr-1 size-4 shrink-0" />}{o.label}
          </label>
        )
      })}
    </div>
  )
}

const toneMore: Record<string, string> = {
  held: 'bg-ok-soft text-ok', planned: 'bg-[#e4e8f5] text-[#2b3a67]', cancelled: 'bg-alert-soft text-alert', rescheduled: 'bg-marigold-soft text-[#7a5200]',
  open: 'bg-ok-soft text-ok', closed: 'bg-[#eceeed] text-ink-soft',
  proficient: 'bg-ok-soft text-ok', developing: 'bg-marigold-soft text-[#7a5200]', beginner: 'bg-alert-soft text-alert',
  completed: 'bg-ok-soft text-ok', resolved: 'bg-ok-soft text-ok', in_progress: 'bg-marigold-soft text-[#7a5200]',
  risk_high: 'bg-alert-soft text-alert', risk_medium: 'bg-marigold-soft text-[#7a5200]', risk_low: 'bg-[#eceeed] text-ink-soft',
  applied: 'bg-[#e4e8f5] text-[#2b3a67]', shortlisted: 'bg-[#e4e8f5] text-[#2b3a67]', interviewed: 'bg-marigold-soft text-[#7a5200]', offered: 'bg-marigold-soft text-[#7a5200]',
  joined: 'bg-ok-soft text-ok', left: 'bg-[#eceeed] text-ink-soft', withdrawn: 'bg-[#eceeed] text-ink-soft', filled: 'bg-[#e4e8f5] text-[#2b3a67]', suspended: 'bg-alert-soft text-alert',
  escalated: 'bg-alert-soft text-alert', draft: 'bg-[#eceeed] text-ink-soft', submitted: 'bg-[#e4e8f5] text-[#2b3a67]', verified: 'bg-ok-soft text-ok', rejected: 'bg-alert-soft text-alert',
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

/** "Last updated 30 Dec 2026, 6:30 pm" under a page title, so readers know how fresh the numbers are. Nothing if no date. */
export function LastUpdated({ at }: { at: string | null | undefined }) {
  const t = useT()
  if (!at) return null
  const d = new Date(at)
  return <p className="text-[13px] text-ink-soft">{t('common.lastUpdated', { when: `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}, ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` })}</p>
}

/** The newest updated_at among some rows. */
export const latest = (rows: object[] | undefined) => (rows ?? []).map(r => (r as { updated_at?: string | null }).updated_at).filter((x): x is string => !!x).sort().at(-1)
