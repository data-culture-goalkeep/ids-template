import { useState } from 'react'
import { Check, ChevronsUpDown, Plus, X } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/shadcn/popover'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/shadcn/command'
import { cn } from '@/lib/utils'
import { useT } from '@/lib/i18n'

export type LookupOption = { value: string; label: string; hint?: string }

/**
 * Picks one record from another table (a class, school, subject, program, year, round…), as opposed to a fixed list
 * of choices (those stay dropdowns). It is shadcn/ui's Combobox pattern, Popover + Command: tap to open, type to search,
 * Enter or tap to choose. `allLabel` adds a "no filter" choice for list filters.
 */
export function Lookup({ value, onChange, options, placeholder, allLabel, disabled, invalid, id, label, compact, createLabel, onCreate }: {
  value: string; onChange: (v: string) => void; options: LookupOption[]; placeholder?: string; allLabel?: string
  disabled?: boolean; invalid?: boolean; id?: string; /** the field's name: read out with the current choice, since a button otherwise announces only its text */ label: string; compact?: boolean
  /** adds a first item that creates a new record instead of picking one (e.g. "Create a staff record") */
  createLabel?: string; onCreate?: () => void
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const current = options.find(o => o.value === value)
  const shown = current?.label ?? (value === '' && allLabel ? allLabel : placeholder ?? t('common.choose'))
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className="relative">
        <PopoverTrigger asChild>
          <button type="button" id={id} role="combobox" aria-label={`${label}: ${shown}`} aria-expanded={open} aria-invalid={invalid || undefined} disabled={disabled}
            className={cn('flex w-full items-center gap-2 rounded-md border border-line bg-white pl-3 pr-10 text-left font-normal', compact ? 'min-h-9 py-1 text-[14px]' : 'min-h-11 py-2 text-[15px]',
              'aria-[invalid=true]:border-alert disabled:cursor-not-allowed disabled:opacity-60', !current && !(value === '' && allLabel) && 'text-ink-soft')}>
            <span className="min-w-0 flex-1 truncate">{shown}</span>
          </button>
        </PopoverTrigger>
        <ChevronsUpDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" />
      </div>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-64 p-0" align="start">
        <Command filter={(v, search) => (v.toLowerCase().includes(search.toLowerCase()) ? 1 : 0)}>
          <CommandInput placeholder={t('lookup.search')} className="text-[15px]" />
          <CommandList>
            <CommandEmpty>{t('lookup.none')}</CommandEmpty>
            <CommandGroup>
              {createLabel && onCreate && (
                <CommandItem forceMount value="__create__" onSelect={() => { onCreate(); setOpen(false) }} className="min-h-10 border-b border-line text-[15px] font-medium text-forest">
                  <Plus aria-hidden className="size-4" />{createLabel}
                </CommandItem>
              )}
              {allLabel && (
                <CommandItem value={allLabel} onSelect={() => { onChange(''); setOpen(false) }} className="min-h-10 text-[15px]">
                  <X aria-hidden className="size-4 opacity-60" />{allLabel}
                </CommandItem>
              )}
              {options.map(o => (
                <CommandItem key={o.value} value={`${o.label} ${o.hint ?? ''} ${o.value}`} onSelect={() => { onChange(o.value); setOpen(false) }} className="min-h-10 text-[15px]">
                  <Check aria-hidden className={cn('size-4', o.value === value ? 'opacity-100' : 'opacity-0')} />
                  <span className="min-w-0 flex-1">{o.label}{o.hint && <span className="block text-[13px] text-ink-soft">{o.hint}</span>}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
