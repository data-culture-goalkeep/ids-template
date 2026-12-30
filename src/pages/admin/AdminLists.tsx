import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useSession } from '../../lib/session'
import { useT } from '../../lib/i18n'
import { saveRows, useRows, uuid, type Change } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { qc } from '../../lib/queryClient'
import { Badge, Button, Field, Input, Notice } from '../../components/ui'
import { Lookup } from '../../components/Lookup'

type Row = { id: string; client_id: string | null; list_name: string; value: string; label_en: string; label_hi: string | null; label_ta: string | null; label_as: string | null
  sort_order: number | null; is_active: boolean | null; attributes: Record<string, unknown> | null }
type Draft = { label_en: string; label_hi: string; label_ta: string; label_as: string; sort_order: string; is_active: boolean; reviewed: boolean }

/** Lists the app itself relies on (module names, settings keys…): not for editing here. */
const SYSTEM_LISTS = new Set(['access_level', 'config_keys', 'module', 'status_field'])
const LANGS = [['label_en', 'English'], ['label_hi', 'हिन्दी'], ['label_ta', 'தமிழ்'], ['label_as', 'অসমীয়া']] as const
const nice = (list: string) => list.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase())
const slug = (s: string) => s.trim().toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').replace(/[\s-]+/g, '_').slice(0, 40)
const draftOf = (r: Row): Draft => ({ label_en: r.label_en, label_hi: r.label_hi ?? '', label_ta: r.label_ta ?? '', label_as: r.label_as ?? '',
  sort_order: String(r.sort_order ?? ''), is_active: r.is_active !== false, reviewed: !r.attributes?.translation_review })

/**
 * Admin: change the choices in a dropdown for this client. Goalkeep's defaults are never changed in place: the first edit
 * saves the client's own copy of that choice, which the app uses instead. Value codes stay fixed because saved records use them;
 * a choice can be hidden instead of deleted.
 */
export function AdminLists() {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const t = useT()
  const [params, setParams] = useSearchParams()
  const all = useRows<Row>('allowed_value', {}, { order: 'sort_order' })
  const { access, isLoading } = useModuleAccess()
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)

  // One row per choice: the client's copy where there is one, else the default.
  const byList = useMemo(() => {
    const m = new Map<string, Map<string, Row>>()
    for (const r of all.data ?? []) {
      if (SYSTEM_LISTS.has(r.list_name) || (r.client_id && r.client_id !== client_id)) continue
      const l = m.get(r.list_name) ?? m.set(r.list_name, new Map()).get(r.list_name)!
      const had = l.get(r.value)
      if (!had || (!had.client_id && r.client_id)) l.set(r.value, r)
    }
    return m
  }, [all.data, client_id])
  const lists = [...byList.keys()].sort()
  const list = params.get('list') || lists[0] || ''

  if (isLoading || all.isLoading) return <p>{t('common.loading')}</p>
  if (access('admin') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  const rows = [...(byList.get(list)?.values() ?? [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
  const needReview = (l: string) => [...(byList.get(l)?.values() ?? [])].filter(r => r.attributes?.translation_review).length

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">{t('adm.lists')}</h1>
        <p className="text-ink-soft">{t('adm.listsSub')}</p>
      </div>
      <div className="max-w-md">
        <Field label={t('adm.list')}>
          <Lookup label={t('adm.list')} value={list} onChange={v => { setMsg(null); setParams({ list: v }, { replace: true }) }}
            options={lists.map(l => ({ value: l, label: nice(l), hint: needReview(l) ? t('adm.toReview', { n: needReview(l) }) : undefined }))} />
        </Field>
      </div>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      {/* Keyed by the rows, so after a save the form starts again from what was stored. */}
      {list && client_id && <ListEditor key={list + rows.map(r => r.id).join()} list={list} rows={rows} clientId={client_id} onMessage={setMsg} canEdit={access('admin') === 'editable'} />}
    </div>
  )
}

function ListEditor({ list, rows, clientId, onMessage: setMsg, canEdit }: { list: string; rows: Row[]; clientId: string; onMessage: (m: { kind: 'success' | 'error'; text: string } | null) => void; canEdit: boolean }) {
  const t = useT()
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => Object.fromEntries(rows.map(r => [r.id, draftOf(r)])))
  const [added, setAdded] = useState<(Draft & { key: string; value: string })[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const isChanged = (r: Row) => JSON.stringify(drafts[r.id]) !== JSON.stringify(draftOf(r))
  const changedRows = rows.filter(isChanged)
  const dirty = changedRows.length > 0 || added.length > 0
  const set = (id: string, k: keyof Draft, v: string | boolean) => setDrafts(d => ({ ...d, [id]: { ...d[id], [k]: v } }))
  const setNew = (key: string, k: string, v: string | boolean) => setAdded(a => a.map(x => x.key === key ? { ...x, [k]: v, ...(k === 'label_en' ? { value: slug(String(v)) } : {}) } : x))

  async function save() {
    setMsg(null)
    const errs: Record<string, string> = {}
    for (const r of changedRows) if (!drafts[r.id].label_en.trim()) errs[r.id] = 'adm.needEnglish'
    const codes = new Set(rows.map(r => r.value))
    for (const a of added) {
      if (!a.label_en.trim() || !a.value) errs[a.key] = 'adm.needEnglish'
      else if (codes.has(a.value)) errs[a.key] = 'adm.duplicate'
      codes.add(a.value)
    }
    setErrors(errs); if (Object.keys(errs).length) return
    const fields = (d: Draft) => ({ label_en: d.label_en.trim(), label_hi: d.label_hi.trim() || null, label_ta: d.label_ta.trim() || null, label_as: d.label_as.trim() || null,
      sort_order: d.sort_order ? +d.sort_order : null, is_active: d.is_active })
    const changes: Change[] = []
    for (const r of changedRows) {
      const d = drafts[r.id], attributes = { ...(r.attributes ?? {}), translation_review: !d.reviewed }
      changes.push(r.client_id
        ? { table: 'allowed_value', op: 'update', row: { id: r.id, ...fields(d), attributes } }
        // A default: save this client's own copy, which the app then uses in its place.
        : { table: 'allowed_value', op: 'insert', row: { id: uuid(), client_id: clientId, list_name: list, value: r.value, ...fields(d), attributes: { ...attributes, overrides_default: true }, source_system: 'app' } })
    }
    const top = Math.max(0, ...rows.map(r => r.sort_order ?? 0))
    added.forEach((a, i) => changes.push({ table: 'allowed_value', op: 'insert', row: { id: uuid(), client_id: clientId, list_name: list, value: a.value,
      ...fields({ ...a, sort_order: a.sort_order || String(top + i + 1) }), attributes: { translation_review: !a.reviewed }, source_system: 'app' } }))
    setBusy(true)
    try {
      await saveRows(changes)
      await qc.invalidateQueries({ queryKey: ['allowed_value'] })
      setAdded([])
      setMsg({ kind: 'success', text: t('adm.listSaved', { n: changes.length }) })
    } catch (x: any) { setMsg({ kind: 'error', text: t('adm.saveError', { msg: x.message ?? String(x) }) }) } finally { setBusy(false) }
  }

  const editor = (id: string, d: Draft, set1: (k: string, v: string | boolean) => void, head: React.ReactNode) => (
    <li key={id} className="rounded-lg border border-line bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">{head}</div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {LANGS.map(([k, name]) => (
          <Field key={k} label={name} required={k === 'label_en'} error={k === 'label_en' && errors[id] ? t(errors[id]) : undefined}>
            <Input aria-invalid={k === 'label_en' && !!errors[id]} value={d[k]} onChange={e => set1(k, e.target.value)} />
          </Field>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
        <Field label={t('adm.order')}><Input inputMode="numeric" className="w-24" value={d.sort_order} onChange={e => set1('sort_order', e.target.value.replace(/\D/g, ''))} /></Field>
        <label className="inline-flex min-h-11 items-center gap-2 text-[15px]">
          <input type="checkbox" className="size-5 accent-forest" checked={d.is_active} onChange={e => set1('is_active', e.target.checked)} />{t('adm.shown')}
        </label>
        <label className="inline-flex min-h-11 items-center gap-2 text-[15px]">
          <input type="checkbox" className="size-5 accent-forest" checked={d.reviewed} onChange={e => set1('reviewed', e.target.checked)} />{t('adm.reviewed')}
        </label>
      </div>
    </li>
  )

  return (
    <div className="space-y-3">
      <fieldset disabled={!canEdit || busy}>
        <ul className="space-y-3" data-config-rows>
          {rows.map(r => editor(r.id, drafts[r.id], (k, v) => set(r.id, k as keyof Draft, v), <>
            <code className="rounded bg-paper px-1.5 py-0.5 text-[13px]">{r.value}</code>
            {r.client_id ? <Badge value="planned" label={t('adm.changed')} /> : <Badge value="closed" label={t('adm.default')} />}
            {!drafts[r.id].is_active && <Badge value="cancelled" label={t('adm.hidden')} />}
            {!drafts[r.id].reviewed && <Badge value="in_progress" label={t('adm.needsReview')} />}
            {isChanged(r) && <span className="text-[13px] text-ink-soft">{t('adm.unsaved')}</span>}
          </>))}
          {added.map(a => editor(a.key, a, (k, v) => setNew(a.key, k, v), <>
            <Badge value="open" label={t('adm.new')} />
            <span className="text-[13px] text-ink-soft">{a.value ? t('adm.code', { code: a.value }) : t('adm.codeFromEnglish')}</span>
            <button type="button" className="ml-auto min-h-9 text-[14px] text-alert underline" onClick={() => setAdded(x => x.filter(y => y.key !== a.key))}>{t('adm.discard')}</button>
          </>))}
        </ul>
      </fieldset>
      {canEdit && (
        <div className="sticky bottom-0 -mx-4 flex flex-wrap gap-3 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur">
          <Button type="button" onClick={save} disabled={!dirty || busy}>{busy ? t('common.saving') : t('adm.saveList')}</Button>
          <Button type="button" variant="quiet" disabled={busy} onClick={() => setAdded(a => [...a, { key: uuid(), value: '', label_en: '', label_hi: '', label_ta: '', label_as: '', sort_order: '', is_active: true, reviewed: false }])}>{t('adm.addValue')}</Button>
        </div>
      )}
    </div>
  )
}
