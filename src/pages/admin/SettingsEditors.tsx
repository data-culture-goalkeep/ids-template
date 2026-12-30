import { useMemo, useState } from 'react'
import { useSession } from '../../lib/session'
import { useAllowedValues } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { useUnsavedForm } from '../../lib/unsaved'
import { saveRows, useRows, uuid, type Change } from '../../lib/store'
import { qc } from '../../lib/queryClient'
import { Button, Checkbox, Field, Input, Notice, Select } from '../../components/ui'

type ConfigRow = { id: string; setting_key: string; setting_value: unknown }

/** Edits one client setting: a set of choices from a list, or a number. */
export function SettingEditor({ settingKey, title, intro, kind, list, min, max, unit, fallback, canEdit, lock, exclude }: {
  settingKey: string; title: string; intro: string; kind: 'checks' | 'number'; list?: string; min?: number; max?: number; unit?: string
  fallback: unknown; canEdit: boolean; /** choices that can't be switched off */ lock?: string[]; /** choices not offered here */ exclude?: string[]
}) {
  const { appUser } = useSession()
  const client_id = appUser!.client_id
  const t = useT()
  const { lang } = useLang()
  const rows = useRows<ConfigRow>('client_config', { client_id, setting_key: settingKey })
  const av = useAllowedValues(list ? [list] : [], lang)
  if (rows.isLoading || av.isLoading) return <p>{t('common.loading')}</p>
  const row = rows.data?.[0] ?? null
  return <SettingForm key={JSON.stringify(row?.setting_value)} {...{ settingKey, title, intro, kind, list, min, max, unit, fallback, canEdit, lock, exclude, row, client_id, av }} />
}

function SettingForm({ settingKey, title, intro, kind, list, min, max, unit, fallback, canEdit, lock, exclude, row, client_id, av }: {
  settingKey: string; title: string; intro: string; kind: 'checks' | 'number'; list?: string; min?: number; max?: number; unit?: string; fallback: unknown
  canEdit: boolean; lock?: string[]; exclude?: string[]; row: ConfigRow | null; client_id: string; av: ReturnType<typeof useAllowedValues>
}) {
  const t = useT()
  const current = row?.setting_value ?? fallback
  const [checks, setChecks] = useState<string[]>(Array.isArray(current) ? current as string[] : [])
  const [num, setNum] = useState(typeof current === 'number' ? String(current) : '')
  const [err, setErr] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const { bind: ub, saved: usaved } = useUnsavedForm(canEdit)
  const value = kind === 'checks' ? checks : num === '' ? null : Number(num)
  const dirty = JSON.stringify(value) !== JSON.stringify(current)

  async function save() {
    setMsg(null)
    if (kind === 'number') {
      const n = Number(num)
      const e = num.trim() === '' ? 'adm.required' : !Number.isInteger(n) ? 'v.wholeNumber' : min != null && n < min ? 'adm.tooLow' : max != null && n > max ? 'adm.tooHigh' : null
      setErr(e); if (e) return
    } else if (!checks.length) { setErr('adm.pickOne'); return }
    setErr(null)
    const change: Change = row
      ? { table: 'client_config', op: 'update', row: { id: row.id, setting_value: value } }
      : { table: 'client_config', op: 'insert', row: { id: uuid(), client_id, setting_key: settingKey, setting_value: value, source_system: 'app' } }
    try {
      await saveRows([change])
      await qc.invalidateQueries({ queryKey: ['setup'] })
      usaved(); setMsg({ kind: 'success', text: t('adm.settingSaved') })
    } catch (x: any) { setMsg({ kind: 'error', text: t('adm.saveError', { msg: x.message ?? String(x) }) }) }
  }

  return (
    <section {...ub} className="space-y-3 rounded-lg border border-line bg-white p-4" aria-labelledby={`s-${settingKey}`}>
      <div>
        <h2 id={`s-${settingKey}`} className="text-lg font-semibold">{title}</h2>
        <p className="text-[14px] text-ink-soft">{intro}</p>
      </div>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      <fieldset disabled={!canEdit}>
        <legend className="sr-only">{title}</legend>
        {kind === 'checks' ? (
          <div className="grid gap-1 sm:grid-cols-2">
            {av.options(list!).filter(o => !exclude?.includes(o.value)).map(o => (
              <label key={o.value} className="inline-flex min-h-11 items-center gap-2 text-[15px]">
                <Checkbox disabled={lock?.includes(o.value)} checked={checks.includes(o.value)}
                  onChange={e => setChecks(c => e.target.checked ? [...c, o.value] : c.filter(x => x !== o.value))} />{o.label}
              </label>
            ))}
          </div>
        ) : (
          <div className="max-w-48">
            <Field label={unit ? `${title} (${unit})` : title} error={err ? t(err) : undefined}>
              <Input inputMode="numeric" aria-invalid={!!err} value={num} onChange={e => setNum(e.target.value)} />
            </Field>
          </div>
        )}
        {kind === 'checks' && err && <p role="alert" className="mt-1 text-[14px] text-alert">{t(err)}</p>}
      </fieldset>
      {canEdit && <Button type="button" disabled={!dirty} onClick={save}>{t('adm.saveSetting')}</Button>}
    </section>
  )
}

type Role = { id: string; name: string }
type Rma = { id: string; role_id: string; module: string; access: string; can_see_personal_data: boolean | null }

/** Who can open which module: one row per role, one dropdown per module, plus whether the role sees personal details. */
/** Role names are stored like field_staff; show them as "Field staff". */
const roleLabel = (n: string) => n.charAt(0).toUpperCase() + n.slice(1).replace(/_/g, ' ')

export function AccessGrid({ canEdit }: { canEdit: boolean }) {
  const { appUser } = useSession()
  const client_id = appUser!.client_id
  const t = useT()
  const { lang } = useLang()
  const roles = useRows<Role>('app_role', { client_id })
  const rma = useRows<Rma>('role_module_access', { client_id })
  const av = useAllowedValues(['module', 'access_level'], lang)
  if (roles.isLoading || rma.isLoading || av.isLoading) return <p>{t('common.loading')}</p>
  // Funder viewers don't use the modules; they'll get the funder reports page once it's built.
  return <AccessForm key={(rma.data ?? []).map(r => r.id + r.access + r.can_see_personal_data).join()} roles={(roles.data ?? []).filter(r => r.name !== 'funder_viewer')} rma={rma.data ?? []} av={av} canEdit={canEdit} client_id={client_id} />
}

function AccessForm({ roles, rma, av, canEdit, client_id }: { roles: Role[]; rma: Rma[]; av: ReturnType<typeof useAllowedValues>; canEdit: boolean; client_id: string }) {
  const t = useT()
  const modules = av.options('module')
  const cell = (r: string, m: string) => rma.find(x => x.role_id === r && x.module === m)
  const start = useMemo(() => Object.fromEntries(roles.flatMap(r => modules.map(m => [`${r.id}|${m.value}`, cell(r.id, m.value)?.access ?? 'hidden']))), [roles, modules.length])
  const startPd = useMemo(() => Object.fromEntries(roles.map(r => [r.id, rma.some(x => x.role_id === r.id && x.can_see_personal_data)])), [roles, rma])
  const [grid, setGrid] = useState<Record<string, string>>(start)
  const [pd, setPd] = useState<Record<string, boolean>>(startPd)
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const { bind: ub2, saved: usaved2 } = useUnsavedForm(canEdit)
  const dirty = JSON.stringify(grid) !== JSON.stringify(start) || JSON.stringify(pd) !== JSON.stringify(startPd)
  // Admins always keep Admin, so nobody can lock the organization out of its own settings.
  const locked = (role: Role, m: string) => role.name === 'admin' && m === 'admin'

  async function save() {
    setMsg(null)
    const changes: Change[] = []
    for (const r of roles) for (const m of modules) {
      const k = `${r.id}|${m.value}`, row = cell(r.id, m.value)
      if (row && (row.access !== grid[k] || !!row.can_see_personal_data !== pd[r.id])) changes.push({ table: 'role_module_access', op: 'update', row: { id: row.id, access: grid[k], can_see_personal_data: pd[r.id] } })
      if (!row && grid[k] !== 'hidden') changes.push({ table: 'role_module_access', op: 'insert', row: { id: uuid(), client_id, role_id: r.id, module: m.value, access: grid[k], can_see_personal_data: pd[r.id], source_system: 'app' } })
    }
    try { await saveRows(changes); usaved2(); setMsg({ kind: 'success', text: t('adm.listSaved', { n: changes.length }) }) }
    catch (x: any) { setMsg({ kind: 'error', text: t('adm.saveError', { msg: x.message ?? String(x) }) }) }
  }

  return (
    <section {...ub2} className="space-y-3" aria-labelledby="acc-h">
      <div>
        <h2 id="acc-h" className="text-lg font-semibold">{t('adm.access')}</h2>
        <p className="text-[14px] text-ink-soft">{t('adm.accessSub')}</p>
      </div>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      <div className="overflow-x-auto rounded-lg border border-line bg-white">
        <table className="w-full min-w-[44rem] text-left text-[15px]">
          <thead className="border-b border-line bg-paper text-[14px] text-ink-soft">
            <tr><th scope="col" className="px-3 py-2 font-medium">{t('adm.module')}</th>
              {roles.map(r => <th key={r.id} scope="col" className="px-3 py-2 font-medium">{roleLabel(r.name)}</th>)}</tr>
          </thead>
          <tbody>
            {modules.map(m => (
              <tr key={m.value} className="border-b border-line last:border-0">
                <th scope="row" className="px-3 py-2 font-normal">{m.label}</th>
                {roles.map(r => (
                  <td key={r.id} className="px-2 py-1.5">
                    <Select density="sm" aria-label={`${m.label}, ${roleLabel(r.name)}`} disabled={!canEdit || locked(r, m.value)} value={grid[`${r.id}|${m.value}`]}
                      options={av.options('access_level')} onChange={e => setGrid(g => ({ ...g, [`${r.id}|${m.value}`]: e.target.value }))} />
                  </td>
                ))}
              </tr>
            ))}
            <tr className="bg-paper">
              <th scope="row" className="px-3 py-2 font-medium">{t('adm.personalData')}</th>
              {roles.map(r => (
                <td key={r.id} className="px-3 py-2">
                  <Checkbox aria-label={`${t('adm.personalData')}, ${roleLabel(r.name)}`} disabled={!canEdit} checked={pd[r.id]} onChange={e => setPd(p => ({ ...p, [r.id]: e.target.checked }))} />
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-[14px] text-ink-soft">{t('adm.funderNote')}</p>
      {canEdit && <Button type="button" disabled={!dirty} onClick={save}>{t('adm.saveList')}</Button>}
    </section>
  )
}
