import { useMemo, useState } from 'react'
import { EditButton, useReadMode } from '../../components/ReadMode'
import { ChevronRight } from 'lucide-react'
import { useSession } from '../../lib/session'
import { useAllowedValues } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { saveRows, useRows, uuid } from '../../lib/store'
import { useModuleAccess, type ModuleKey } from '../../lib/modules'
import { useUnsavedChanges } from '../../lib/unsaved'
import { track } from '../../lib/analytics'
import { Badge, Button, Checkbox, Field, Input, Notice, SearchInput, Segmented, Select } from '../../components/ui'
import { FilterSummary, usePaged } from '../../components/ListTools'
import { RecordPanel, useRecordPanel } from '../../components/RecordPanel'
import { AuditInfo } from '../../components/AuditInfo'

export type Org = {
  id: string; name: string; org_type: string | null; roles: string[] | null; sector: string | null; status: string | null
  created_at?: string | null; created_by?: string | null; updated_at?: string | null; last_updated_by?: string | null
}

/**
 * Organizations as a list, like Participants or Staff: one filter card, chips, a table (cards on phones), paging, and
 * a side panel to add or change one without leaving the list. An organization can play several roles at once (an
 * employer that also funds a program), so roles are ticked, not picked one at a time.
 * `role` narrows the list to one role (Employers) and ticks it on new organizations.
 */
export function OrgList({ module, role, title, sub, addLabel }: { module: ModuleKey; role?: string; title: string; sub: string; addLabel: string }) {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const t = useT()
  const av = useAllowedValues(['org_role', 'org_type', 'org_status'], lang)
  const orgs = useRows<Org>('organisation', { client_id }, { enabled: !!client_id })
  const { access, isLoading } = useModuleAccess()
  const panel = useRecordPanel()
  const [q, setQ] = useState('')
  const [kind, setKind] = useState('')
  const [roleF, setRoleF] = useState('')
  const [status, setStatus] = useState('active')
  const [msg, setMsg] = useState<string | null>(null)

  const all = useMemo(() => (orgs.data ?? []).filter(o => !role || (o.roles ?? []).includes(role)), [orgs.data, role])
  const needle = q.trim().toLowerCase()
  const shown = useMemo(() => all.filter(o => (!needle || [o.name, o.sector].some(x => x?.toLowerCase().includes(needle)))
    && (!kind || o.org_type === kind) && (!roleF || (o.roles ?? []).includes(roleF)) && (!status || (o.status ?? 'active') === status))
    .sort((a, b) => a.name.localeCompare(b.name)), [all, needle, kind, roleF, status])
  const { pageRows, pager, anchor } = usePaged(shown, `org-${role ?? 'all'}`, [q, kind, roleF, status])

  if (isLoading || orgs.isLoading || av.isLoading) return <p>{t('common.loading')}</p>
  if (orgs.error) return <Notice kind="error">{t('adm.loadError', { msg: orgs.error.message })}</Notice>
  if (access(module) === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  const canEdit = access(module) === 'editable'
  const roleLabels = (o: Org) => (o.roles ?? []).map(r => av.label('org_role', r)).join(', ')
  const openOrg = panel.open === 'new' ? null : all.find(o => o.id === panel.open) ?? (orgs.data ?? []).find(o => o.id === panel.open)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="text-ink-soft">{sub.replace('{n}', String(all.filter(o => (o.status ?? 'active') === 'active').length))}</p>
        </div>
        {canEdit && <Button onClick={() => panel.show('new')}>{addLabel}</Button>}
      </div>
      {msg && <Notice kind="success">{msg}</Notice>}

      <div className="grid gap-3 rounded-lg border border-line bg-white p-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={t('cas.search')}><SearchInput placeholder={t('org.searchPlaceholder')} value={q} onChange={e => setQ(e.target.value)} /></Field>
        <Field label={t('org.kind')}><Select value={kind} placeholder={t('org.anyKind')} options={av.options('org_type')} onChange={e => setKind(e.target.value)} /></Field>
        {!role && <Field label={t('org.roles')}><Select value={roleF} placeholder={t('org.anyRole')} options={av.options('org_role')} onChange={e => setRoleF(e.target.value)} /></Field>}
        <Field label={t('f.status')}><Select value={status} placeholder={t('org.anyStatus')} options={av.options('org_status')} onChange={e => setStatus(e.target.value)} /></Field>
      </div>
      <FilterSummary shown={shown.length} total={all.length} onReset={() => { setQ(''); setKind(''); setRoleF(''); setStatus('') }} chips={[
        ...(needle ? [{ label: `${t('cas.search')}: ${q.trim()}`, onRemove: () => setQ('') }] : []),
        ...(kind ? [{ label: `${t('org.kind')}: ${av.label('org_type', kind)}`, onRemove: () => setKind('') }] : []),
        ...(roleF ? [{ label: `${t('org.roles')}: ${av.label('org_role', roleF)}`, onRemove: () => setRoleF('') }] : []),
        ...(status ? [{ label: `${t('f.status')}: ${av.label('org_status', status)}`, onRemove: () => setStatus('') }] : []),
      ]} />
      {anchor}

      {shown.length === 0 ? (
        <Notice>{all.length ? t('org.noneMatch') : t('org.none')}{!all.length && canEdit && <> <button type="button" className="font-semibold underline" onClick={() => panel.show('new')}>{addLabel}</button></>}</Notice>
      ) : <>
        <ul className="space-y-2 sm:hidden">
          {pageRows.map(o => (
            <li key={o.id}>
              <button type="button" onClick={() => panel.show(o.id)} className="block w-full rounded-lg border border-line bg-white p-3 text-left">
                <span className="flex items-start justify-between gap-2">
                  <span className="font-medium">{o.name}</span>
                  <span className="flex items-center gap-2"><Badge value={o.status ?? 'active'} label={av.label('org_status', o.status ?? 'active')} /><ChevronRight aria-hidden className="size-5 text-ink-soft" /></span>
                </span>
                <span className="mt-1 block text-[13px] text-ink-soft">{[av.label('org_type', o.org_type), roleLabels(o), o.sector].filter(Boolean).join(' · ')}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="hidden rounded-lg border border-line bg-white sm:block lg:overflow-clip">
          <table className="w-full text-left text-[15px]">
            <thead className="sticky top-[var(--app-header,0px)] z-10 border-b border-line bg-surface-2 text-[14px] text-ink-soft">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">{t('adm.name')}</th>
                <th scope="col" className="px-3 py-2 font-medium">{t('org.kind')}</th>
                <th scope="col" className="px-3 py-2 font-medium">{t('org.roles')}</th>
                <th scope="col" className="px-3 py-2 font-medium">{t('f.status')}</th>
                <th scope="col" className="w-10"><span className="sr-only">{t('common.view')}</span></th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map(o => (
                <tr key={o.id} className={`relative border-b border-line last:border-0 hover:bg-paper ${panel.open === o.id ? 'bg-accent' : ''}`}>
                  <td className="max-w-72 px-4 py-2.5">
                    <button type="button" onClick={() => panel.show(o.id)} title={o.name} className="block max-w-full truncate text-left font-medium after:absolute after:inset-0">{o.name}</button>
                    {o.sector && <span className="block truncate text-[13px] text-ink-soft">{o.sector}</span>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">{av.label('org_type', o.org_type) || '—'}</td>
                  <td className="px-3 py-2.5 text-[14px]">{roleLabels(o) || '—'}</td>
                  <td className="px-3 py-2.5"><Badge value={o.status ?? 'active'} label={av.label('org_status', o.status ?? 'active')} /></td>
                  <td className="pr-3"><ChevronRight aria-hidden className="size-5 text-ink-soft" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>}
      {pager}

      <RecordPanel open={!!panel.open} onClose={() => panel.show(null)} title={openOrg?.name ?? addLabel}>
        {panel.open && (panel.open === 'new' || openOrg) && (
          <OrgForm key={panel.open} org={openOrg ?? null} role={role} canEdit={canEdit} av={av} clientId={client_id!}
            names={(orgs.data ?? []).filter(o => o.id !== openOrg?.id).map(o => o.name)} addLabel={addLabel}
            onDone={(name, isNew) => { setMsg(t(isNew ? 'org.added' : 'org.saved', { name })); panel.show(null) }} onCancel={() => panel.show(null)} />
        )}
      </RecordPanel>
    </div>
  )
}

type Form = { name: string; org_type: string; roles: string[]; sector: string; status: string }

function OrgForm({ org, role, canEdit, av, clientId, names, addLabel, onDone, onCancel }: {
  org: Org | null; role?: string; canEdit: boolean; av: ReturnType<typeof useAllowedValues>; clientId: string; names: string[]; addLabel: string
  onDone: (name: string, isNew: boolean) => void; onCancel: () => void
}) {
  const t = useT()
  const rm = useReadMode(!org)
  const editable = canEdit && rm.editing
  const start: Form = { name: org?.name ?? '', org_type: org?.org_type ?? 'company', roles: org?.roles ?? (role ? [role] : []), sector: org?.sector ?? '', status: org?.status ?? 'active' }
  const [f, setF] = useState(start)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const dirty = JSON.stringify(f) !== JSON.stringify(start)
  const { allow } = useUnsavedChanges(editable && dirty)
  const check = (k: keyof Form, v: Form) => {
    if (k === 'name') return !v.name.trim() ? 'v.name' : names.some(n => n.trim().toLowerCase() === v.name.trim().toLowerCase()) ? 'org.exists' : ''
    if (k === 'roles') return v.roles.length ? '' : 'org.pickRole'
    if (k === 'org_type') return v.org_type ? '' : 'v.required'
    return ''
  }
  const blur = (k: keyof Form) => () => setErrors(e => ({ ...e, [k]: check(k, f) }))
  const set = <K extends keyof Form>(k: K, v: Form[K]) => { const n = { ...f, [k]: v }; setF(n); if (errors[k]) setErrors(e => ({ ...e, [k]: check(k, n) })) }

  async function save() {
    const errs = Object.fromEntries((['name', 'org_type', 'roles'] as const).map(k => [k, check(k, f)]).filter(([, v]) => v))
    setErrors(errs)
    if (Object.keys(errs).length) { document.querySelector<HTMLElement>('[data-org-form] [aria-invalid=true]')?.focus(); return }
    setBusy(true); setErr(null)
    try {
      const row = { name: f.name.trim(), org_type: f.org_type, roles: f.roles, sector: f.sector.trim() || null, status: f.status }
      allow()
      await saveRows([org ? { table: 'organisation', op: 'update', row: { id: org.id, ...row } }
        : { table: 'organisation', op: 'insert', row: { id: uuid(), client_id: clientId, source_system: 'app', ...row } }])
      track(org ? 'org_updated' : 'org_added', { roles: f.roles.join(',') })
      onDone(row.name, !org)
    } catch (x: any) { allow(false); setErr(t('adm.saveError', { msg: x.message ?? String(x) })) } finally { setBusy(false) }
  }

  return (
    <div ref={rm.root} data-readmode={!editable ? '' : undefined} className="space-y-4" data-org-form>
      <div className="flex flex-wrap items-start justify-between gap-3"><h2 className="text-xl font-bold">{org ? org.name : addLabel}</h2><EditButton show={canEdit && !rm.editing} onEdit={rm.edit} /></div>
      {err && <Notice kind="error">{err}</Notice>}
      <fieldset disabled={!editable || busy} className="space-y-4 rounded-lg border border-line bg-white p-4">
        <Field label={t('adm.name')} required error={errors.name ? t(errors.name) : undefined}>
          <Input aria-invalid={!!errors.name} value={f.name} onChange={e => set('name', e.target.value)} onBlur={blur('name')} />
        </Field>
        <Field label={t('org.kind')} required info={t('info.orgKind')} error={errors.org_type ? t(errors.org_type) : undefined}>
          <Select aria-invalid={!!errors.org_type} value={f.org_type} options={av.options('org_type')} onChange={e => set('org_type', e.target.value)} />
        </Field>
        <fieldset aria-describedby={errors.roles ? 'org-roles-err' : undefined}>
          <legend className="mb-1 text-sm font-medium">{t('org.roles')} <span className="text-alert" aria-hidden>*</span></legend>
          <p className="mb-1 text-[13px] text-ink-soft">{t('org.rolesHint')}</p>
          <div className="grid gap-x-4 sm:grid-cols-2">
            {av.options('org_role').map(o => (
              <label key={o.value} className="inline-flex min-h-11 items-center gap-2 text-[15px]">
                <Checkbox checked={f.roles.includes(o.value)} onChange={e => set('roles', e.target.checked ? [...f.roles, o.value] : f.roles.filter(x => x !== o.value))} />{o.label}
              </label>
            ))}
          </div>
          {errors.roles && <p id="org-roles-err" role="alert" className="mt-1 text-[13px] text-alert">{t(errors.roles)}</p>}
        </fieldset>
        <Field label={t('adm.sector')} hint={t('adm.sectorHint')}><Input value={f.sector} onChange={e => set('sector', e.target.value)} /></Field>
        <Segmented name="org-status" label={t('f.status')} value={f.status} onChange={v => set('status', v)} options={av.options('org_status')} />
      </fieldset>
      {org && <AuditInfo row={org} />}
      {editable && (
        <div className="flex gap-3">
          <Button onClick={save} disabled={busy}>{busy ? t('common.saving') : org ? t('stf.saveChanges') : t('org.save')}</Button>
          <Button variant="quiet" onClick={org ? () => { setF(start); setErrors({}); setErr(null); rm.view() } : onCancel}>{t('common.cancel')}</Button>
        </div>
      )}
    </div>
  )
}
