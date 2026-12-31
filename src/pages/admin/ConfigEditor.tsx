import { useMemo, useState, type ReactNode } from 'react'
import { useSession } from '../../lib/session'
import { useAllowedValues } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { useUnsavedChanges } from '../../lib/unsaved'
import { usePaged } from '../../components/ListTools'
import { saveRows, useRows, uuid, type Change, type Where } from '../../lib/store'
import { qc } from '../../lib/queryClient'
import { Badge, Button, Checkbox, Field, Input, Notice, Select, Textarea } from '../../components/ui'
import { Lookup, type LookupOption } from '../../components/Lookup'

/**
 * One editable field. `key` may reach into the attributes JSON ("attributes.sort").
 * list: a dropdown from allowed_value. ref: a lookup of other records. pct: a share stored as 0–1, shown as a percentage.
 */
export type FieldSpec = {
  key: string; label: string; type: 'text' | 'textarea' | 'number' | 'pct' | 'date' | 'bool' | 'list' | 'ref'
  list?: string; options?: LookupOption[]; required?: boolean; hint?: string; wide?: boolean; min?: number; max?: number; integer?: boolean; currency?: boolean
  /** shown read-only once the row is saved (codes that records point at) */
  fixedOnceSaved?: boolean
}
type Row = Record<string, any> & { id: string }

// "attributes.levels.developing" reaches into the attributes JSON; plain keys are columns.
const get = (r: Row, key: string) => key.split('.').reduce<any>((o, k) => o?.[k], r)
function setPath(obj: Record<string, any>, path: string[], v: unknown) {
  const [k, ...rest] = path
  if (!rest.length) obj[k] = v
  else { obj[k] = { ...(obj[k] ?? {}) }; setPath(obj[k], rest, v) }
}
const toText = (f: FieldSpec, v: unknown) => v == null ? '' : f.type === 'pct' ? String(Math.round(Number(v) * 1000) / 10) : f.type === 'bool' ? (v ? '1' : '') : String(v)
const fromText = (f: FieldSpec, s: string): unknown => {
  if (f.type === 'bool') return s === '1'
  if (s.trim() === '') return null
  if (f.type === 'number') return Number(s)
  if (f.type === 'pct') return Number(s) / 100
  return s.trim()
}

/**
 * Edits the rows of one setup table for this client. Rows are changed in place and saved together; new rows can be added;
 * nothing is deleted (use the row's status, or "Shown", to retire it), because saved records may point at it.
 */
export function ConfigEditor({ table, where, keep, fields, title, intro, rowTitle, sort, defaults, addLabel, canEdit, unique, extra, transform }: {
  table: string; where?: Where; /** which rows of the table this editor shows, beyond `where` (say, organizations that are employers) */ keep?: (r: Row) => boolean; fields: FieldSpec[]; title: string; intro?: string; rowTitle: (r: Row) => string; sort?: (a: Row, b: Row) => number
  defaults?: Record<string, unknown>; addLabel: string; canEdit: boolean; unique?: string; extra?: ReactNode
  /** fills in values worked out from the fields before saving */ transform?: (row: Record<string, unknown>, base: Row | null) => Record<string, unknown>
}) {
  const { appUser } = useSession()
  const client_id = appUser!.client_id
  const t = useT()
  const { lang } = useLang()
  const filter = { client_id, ...(where ?? {}) }
  const rows = useRows<Row>(table, filter)
  const av = useAllowedValues([...new Set(fields.filter(f => f.list).map(f => f.list!))], lang)
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const sorted = useMemo(() => [...(rows.data ?? [])].filter(r => !keep || keep(r)).sort(sort ?? ((a, b) => String(rowTitle(a)).localeCompare(String(rowTitle(b))))), [rows.data, sort, rowTitle, keep])

  if (rows.isLoading || av.isLoading) return <p>{t('common.loading')}</p>
  if (rows.error) return <Notice kind="error">{t('adm.saveError', { msg: rows.error.message })}</Notice>
  return (
    <section className="space-y-3" aria-labelledby={`h-${table}`}>
      <div>
        <h2 id={`h-${table}`} className="text-lg font-semibold">{title}</h2>
        {intro && <p className="text-[14px] text-ink-soft">{intro}</p>}
      </div>
      {extra}
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      {/* Keyed by what is stored, so after a save the form starts again from the saved rows. */}
      <Rows key={sorted.map(r => r.id + (r.updated_at ?? '')).join()} {...{ table, fields, rowTitle, defaults, addLabel, canEdit, unique, client_id, where, av, transform }}
        rows={sorted} onMessage={setMsg} />
    </section>
  )
}

function Rows({ table, fields, rows, rowTitle, defaults, addLabel, canEdit, unique, client_id, where, av, onMessage, transform }: {
  table: string; fields: FieldSpec[]; rows: Row[]; rowTitle: (r: Row) => string; defaults?: Record<string, unknown>; addLabel: string; canEdit: boolean
  unique?: string; client_id: string; where?: Where; av: ReturnType<typeof useAllowedValues>; onMessage: (m: { kind: 'success' | 'error'; text: string } | null) => void
  transform?: (row: Record<string, unknown>, base: Row | null) => Record<string, unknown>
}) {
  const t = useT()
  const draftOf = (r: Row | null) => Object.fromEntries(fields.map(f => [f.key, r ? toText(f, get(r, f.key)) : toText(f, defaults?.[f.key])]))
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>(() => Object.fromEntries(rows.map(r => [r.id, draftOf(r)])))
  const [added, setAdded] = useState<{ key: string; d: Record<string, string> }[]>([])
  const [errors, setErrors] = useState<Record<string, Record<string, string>>>({})
  const [busy, setBusy] = useState(false)
  const changed = rows.filter(r => JSON.stringify(drafts[r.id]) !== JSON.stringify(draftOf(r)))
  const dirty = changed.length > 0 || added.length > 0
  // Leaving with edited or added rows asks first; after a save the rows reload and nothing is dirty.
  const { allow: usavedAllow } = useUnsavedChanges(canEdit && dirty)
  const usaved = () => usavedAllow()
  const { pageRows, pager, anchor } = usePaged(rows, `config-${rows[0]?.client_id ?? ''}`)

  function check(d: Record<string, string>) {
    const e: Record<string, string> = {}
    for (const f of fields) {
      const v = d[f.key]
      if (f.required && f.type !== 'bool' && !v?.trim()) e[f.key] = 'adm.required'
      else if ((f.type === 'number' || f.type === 'pct') && v?.trim()) {
        const n = Number(v)
        if (!Number.isFinite(n)) e[f.key] = 'v.number'
        else if (f.integer && !Number.isInteger(n)) e[f.key] = 'v.wholeNumber'
        else if (f.min != null && n < f.min) e[f.key] = 'adm.tooLow'
        else if ((f.max ?? (f.type === 'pct' ? 100 : null)) != null && n > (f.max ?? 100)) e[f.key] = 'adm.tooHigh'
      }
    }
    return e
  }

  async function save() {
    onMessage(null)
    const errs: Record<string, Record<string, string>> = {}
    for (const r of changed) { const e = check(drafts[r.id]); if (Object.keys(e).length) errs[r.id] = e }
    for (const a of added) { const e = check(a.d); if (Object.keys(e).length) errs[a.key] = e }
    if (unique) {
      const seen = new Map<string, string>()
      for (const [id, d] of [...rows.map(r => [r.id, drafts[r.id]] as const), ...added.map(a => [a.key, a.d] as const)]) {
        const v = d[unique]?.trim().toLowerCase(); if (!v) continue
        if (seen.has(v)) errs[id] = { ...(errs[id] ?? {}), [unique]: 'adm.notUnique' }
        seen.set(v, id)
      }
    }
    setErrors(errs)
    if (Object.keys(errs).length) { document.querySelector<HTMLElement>('[aria-invalid=true]')?.focus(); return }
    const build = (d: Record<string, string>, base: Row | null) => {
      const row: Record<string, unknown> = {}
      const attrs: Record<string, unknown> = { ...(base?.attributes ?? {}) }
      let touchedAttrs = false
      for (const f of fields) {
        if (base && f.fixedOnceSaved) continue
        const v = fromText(f, d[f.key])
        if (f.key.startsWith('attributes.')) { setPath(attrs, f.key.split('.').slice(1), v); touchedAttrs = true } else row[f.key] = v
      }
      if (touchedAttrs) row.attributes = attrs
      return transform ? transform(row, base) : row
    }
    const changes: Change[] = [
      ...changed.map(r => ({ table, op: 'update' as const, row: { id: r.id, ...build(drafts[r.id], r) } })),
      ...added.map(a => ({ table, op: 'insert' as const, row: { id: uuid(), client_id, ...(where ?? {}), ...(defaults ?? {}), ...build(a.d, null), source_system: 'app' } })),
    ]
    setBusy(true)
    try {
      await saveRows(changes)
      await qc.invalidateQueries({ queryKey: ['setup'] })
      usaved(); onMessage({ kind: 'success', text: t('adm.listSaved', { n: changes.length }) })
    } catch (x: any) { onMessage({ kind: 'error', text: t('adm.saveError', { msg: x.message ?? String(x) }) }) } finally { setBusy(false) }
  }

  const control = (id: string, f: FieldSpec, d: Record<string, string>, set: (v: string) => void, saved: boolean) => {
    const err = errors[id]?.[f.key], invalid = !!err
    const off = !canEdit || busy || (saved && !!f.fixedOnceSaved)
    const input = f.type === 'bool'
      ? <Checkbox disabled={off} checked={d[f.key] === '1'} onChange={e => set(e.target.checked ? '1' : '')} label={f.label} />
      : f.type === 'list' ? <Select aria-invalid={invalid} disabled={off} value={d[f.key]} placeholder={t('common.choose')} options={av.options(f.list!)} onChange={e => set(e.target.value)} />
      : f.type === 'ref' ? <Lookup label={f.label} invalid={invalid} disabled={off} value={d[f.key]} options={f.options ?? []} allLabel={f.required ? undefined : t('adm.none')} onChange={set} />
      : f.type === 'textarea' ? <Textarea aria-invalid={invalid} disabled={off} value={d[f.key]} onChange={e => set(e.target.value)} />
      : <Input aria-invalid={invalid} disabled={off} type={f.type === 'date' ? 'date' : 'text'} inputMode={f.type === 'number' || f.type === 'pct' ? 'decimal' : undefined} value={d[f.key]} onChange={e => set(e.target.value)} />
    if (f.type === 'bool') return <div key={f.key} className="self-end">{input}</div>
    return (
      <div key={f.key} className={f.wide ? 'sm:col-span-2 lg:col-span-3' : ''}>
        <Field label={f.type === 'pct' ? `${f.label} (%)` : f.label} required={f.required} hint={f.hint} amount={f.currency ? d[f.key] : undefined} error={err ? t(err) : undefined}>{input}</Field>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {rows.length === 0 && added.length === 0 && <Notice>{t('adm.empty')}</Notice>}
      {anchor}
      <ul className="space-y-3" data-config-rows>
        {pageRows.map(r => (
          <li key={r.id} className="rounded-lg border border-line bg-white p-4">
            <div className="mb-2 flex items-center gap-2">
              <h3 className="mr-auto font-medium">{rowTitle(r) || '—'}</h3>
              {changed.includes(r) && <span className="text-[13px] text-ink-soft">{t('adm.unsaved')}</span>}
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {fields.map(f => control(r.id, f, drafts[r.id], v => setDrafts(d => ({ ...d, [r.id]: { ...d[r.id], [f.key]: v } })), true))}
            </div>
          </li>
        ))}
        {added.map(a => (
          <li key={a.key} className="rounded-lg border border-forest/40 bg-white p-4">
            <div className="mb-2 flex items-center gap-2">
              <Badge value="open" label={t('adm.new')} />
              <Button variant="link" className="text-alert! hover:text-alert! ml-auto" onClick={() => setAdded(x => x.filter(y => y.key !== a.key))}>{t('adm.discard')}</Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {fields.map(f => control(a.key, f, a.d, v => setAdded(x => x.map(y => y.key === a.key ? { ...y, d: { ...y.d, [f.key]: v } } : y)), false))}
            </div>
          </li>
        ))}
      </ul>
      {pager}
      {canEdit && (
        <div className="sticky bottom-0 -mx-4 flex flex-wrap gap-3 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur">
          <Button type="button" onClick={save} disabled={!dirty || busy}>{busy ? t('common.saving') : t('adm.saveList')}</Button>
          <Button type="button" variant="quiet" disabled={busy} onClick={() => setAdded(x => [...x, { key: uuid(), d: draftOf(null) }])}>{addLabel}</Button>
        </div>
      )}
    </div>
  )
}
