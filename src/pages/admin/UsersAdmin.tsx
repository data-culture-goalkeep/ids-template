import { useMemo, useState } from 'react'
import { useSession } from '../../lib/session'
import { useT } from '../../lib/i18n'
import { saveRows, todayIso, useRows, uuid, type Change } from '../../lib/store'
import { useUnsavedChanges } from '../../lib/unsaved'
import { track } from '../../lib/analytics'
import { OFFLINE } from '../../lib/powersync'
import { staffChanges, useStaff } from '../../lib/staff'
import { Badge, Button, Field, Input, Notice, SearchInput, Select } from '../../components/ui'
import { Lookup } from '../../components/Lookup'
import { usePaged } from '../../components/ListTools'

type User = { id: string; client_id: string; display_name: string; email: string | null; status: string; auth_user_id: string | null; person_id: string | null; attributes: { system?: boolean } | null; updated_at?: string }
type Role = { id: string; name: string; description: string | null }
type UserRole = { id: string; app_user_id: string; role_id: string }
type Draft = { role_id: string; status: string; person_id: string }

const NEW = '__new_staff__'
const ROLE_ORDER = ['admin', 'leadership', 'program_manager', 'field_staff', 'funder_viewer']
export const roleLabel = (n: string) => n.charAt(0).toUpperCase() + n.slice(1).replace(/_/g, ' ')
const isEmail = (v: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)

/**
 * Everyone who can sign in, their role, and whether they're active. People sign in with Google using the email here;
 * the account links itself on their first sign-in. Each person has one role. Suspending someone stops their access at
 * once and keeps their records; nothing is deleted. The last active admin can't be suspended or moved off Admin.
 */
export function UsersAdmin({ canEdit }: { canEdit: boolean }) {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const t = useT()
  const users = useRows<User>('app_user', { client_id }, { enabled: !!client_id })
  const roles = useRows<Role>('app_role', { client_id }, { enabled: !!client_id })
  const links = useRows<UserRole>('user_role', { client_id }, { enabled: !!client_id })
  const staff = useStaff(client_id)
  if (users.isLoading || roles.isLoading || links.isLoading || staff.isLoading) return <p>{t('common.loading')}</p>
  if (users.error || roles.error || links.error) return <Notice kind="error">{t('adm.loadError', { msg: (users.error ?? roles.error ?? links.error)!.message })}</Notice>
  const list = (users.data ?? []).filter(u => !u.attributes?.system)
  const sorted = [...(roles.data ?? [])].sort((a, b) => ROLE_ORDER.indexOf(a.name) - ROLE_ORDER.indexOf(b.name))
  return <Editor key={list.map(u => u.id + (u.updated_at ?? '')).join() + (links.data ?? []).map(l => l.role_id).join()} users={list} roles={sorted} links={links.data ?? []}
    people={(staff.data ?? []).filter(m => m.active).map(m => ({ value: m.person.id, label: m.name || t('common.unnamed') }))} canEdit={canEdit} me={appUser!.id} clientId={client_id!} />
}

function Editor({ users, roles, links, people, canEdit, me, clientId }: { users: User[]; roles: Role[]; links: UserRole[]; people: { value: string; label: string }[]; canEdit: boolean; me: string; clientId: string }) {
  const t = useT()
  const roleOf = (u: string) => links.find(l => l.app_user_id === u)
  const start = useMemo(() => Object.fromEntries(users.map(u => [u.id, { role_id: roleOf(u.id)?.role_id ?? '', status: u.status, person_id: u.person_id ?? '' }])), [users, links]) // eslint-disable-line
  const [drafts, setDrafts] = useState<Record<string, Draft>>(start)
  const [q, setQ] = useState('')
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState(false)
  const blank = { display_name: '', email: '', role_id: roles.find(r => r.name === 'field_staff')?.id ?? '', person_id: '' }
  const [nu, setNu] = useState(blank)
  const [nuErr, setNuErr] = useState<Record<string, string>>({})
  const changed = users.filter(u => JSON.stringify(drafts[u.id]) !== JSON.stringify(start[u.id]))
  const dirty = changed.length > 0 || (adding && !!(nu.display_name || nu.email))
  const { allow } = useUnsavedChanges(canEdit && dirty)
  const adminId = roles.find(r => r.name === 'admin')?.id
  const needle = q.trim().toLowerCase()
  const shown = users.filter(u => !needle || [u.display_name, u.email].some(x => x?.toLowerCase().includes(needle)))
    .sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active') || a.display_name.localeCompare(b.display_name))
  const { pageRows, pager, anchor } = usePaged(shown, 'users', [q])
  const set = (id: string, k: keyof Draft, v: string) => setDrafts(d => ({ ...d, [id]: { ...d[id], [k]: v } }))
  const takenPerson = (pid: string, except: string) => !!pid && pid !== NEW && Object.entries(drafts).some(([id, d]) => id !== except && d.person_id === pid)

  function problems(): string | null {
    const activeAdmins = users.filter(u => drafts[u.id].status === 'active' && drafts[u.id].role_id === adminId)
    if (!activeAdmins.length) return 'v.lastAdmin'
    const mine = drafts[me]
    if (mine && (mine.status !== 'active' || mine.role_id !== adminId)) return 'v.notYourself'
    for (const u of users) if (takenPerson(drafts[u.id].person_id, u.id)) return 'v.staffTaken'
    return null
  }
  async function save() {
    setMsg(null)
    const p = problems(); if (p) { setMsg({ kind: 'error', text: t(p) }); return }
    const ch: Change[] = []
    for (const u of changed) {
      const d = drafts[u.id], was = start[u.id]
      let pid = d.person_id
      if (pid === NEW) { const s_ = newStaff(u.display_name, u.email); pid = s_.pid; ch.push(...s_.changes) }
      if (d.status !== was.status || d.person_id !== was.person_id) ch.push({ table: 'app_user', op: 'update', row: { id: u.id, status: d.status, person_id: pid || null } })
      if (d.role_id !== was.role_id) {
        const link = roleOf(u.id)
        ch.push(link ? { table: 'user_role', op: 'update', row: { id: link.id, role_id: d.role_id } } : { table: 'user_role', op: 'insert', row: { id: uuid(), client_id: clientId, app_user_id: u.id, role_id: d.role_id } })
      }
    }
    setBusy(true)
    try { await saveRows(ch); allow(); track('user_updated', { n: changed.length, offline_mode: OFFLINE }); setMsg({ kind: 'success', text: t('usr.saved', { n: changed.length }) }) }
    catch (x: any) { setMsg({ kind: 'error', text: t('adm.saveError', { msg: x.message ?? String(x) }) }) } finally { setBusy(false) }
  }
  async function addUser() {
    const e: Record<string, string> = {}
    const email = nu.email.trim().toLowerCase()
    if (nu.display_name.trim().length < 2) e.display_name = 'v.name'
    if (!isEmail(email)) e.email = 'v.email'
    else if (users.some(u => u.email?.toLowerCase() === email)) e.email = 'v.emailTaken'
    if (!nu.role_id) e.role_id = 'v.role'
    if (takenPerson(nu.person_id, '')) e.person_id = 'v.staffTaken'
    setNuErr(e); if (Object.keys(e).length) return
    const id = uuid()
    const made = nu.person_id === NEW ? newStaff(nu.display_name.trim(), email) : null
    setBusy(true)
    try {
      await saveRows([
        ...(made?.changes ?? []),
        { table: 'app_user', op: 'insert', row: { id, client_id: clientId, display_name: nu.display_name.trim(), email, status: 'active', person_id: made?.pid ?? (nu.person_id || null) } },
        { table: 'user_role', op: 'insert', row: { id: uuid(), client_id: clientId, app_user_id: id, role_id: nu.role_id } },
      ])
      allow(); track('user_added', { role: roles.find(r => r.id === nu.role_id)?.name ?? '', offline_mode: OFFLINE })
      setMsg({ kind: 'success', text: t('usr.added', { name: nu.display_name.trim(), email }) }); setNu(blank); setAdding(false)
    } catch (x: any) { setMsg({ kind: 'error', text: t('adm.saveError', { msg: x.message ?? String(x) }) }) } finally { setBusy(false) }
  }
  const roleOptions = roles.map(r => ({ value: r.id, label: roleLabel(r.name) }))
  // "Create a staff record" picks this placeholder; the staff record is made, with the user's name and email, when the change is saved.
  const newStaff = (name: string, email: string | null) => staffChanges({ full_name: name, phone: '', email: email ?? '', gender: '', site_id: '', joined_on: todayIso() }, { clientId, programId: null })
  const peopleFor = (name: string, pid: string) => pid === NEW ? [{ value: NEW, label: t('usr.newStaffFor', { name: name || t('usr.thisUser') }) }, ...people] : people
  const ne = (k: string) => nuErr[k] ? t(nuErr[k]) : undefined

  return (
    <section className="space-y-4" aria-labelledby="usr-h">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h2 id="usr-h" className="text-lg font-semibold">{t('usr.title')}</h2>
          <p className="max-w-[70ch] text-[15px] text-ink-soft">{t('usr.sub')}</p>
        </div>
        {canEdit && !adding && <Button variant="quiet" onClick={() => setAdding(true)}>{t('usr.add')}</Button>}
      </div>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}

      <dl className="grid gap-2 rounded-lg border border-line bg-white p-4 text-[14px] sm:grid-cols-2">
        {roles.map(r => <div key={r.id}><dt className="font-medium">{roleLabel(r.name)}</dt><dd className="text-ink-soft">{t(`usr.role.${r.name}`) !== `usr.role.${r.name}` ? t(`usr.role.${r.name}`) : r.description ?? ''}</dd></div>)}
      </dl>

      {adding && (
        <fieldset disabled={busy} className="grid gap-3 rounded-lg border border-forest/40 bg-white p-4 sm:grid-cols-2" aria-label={t('usr.add')}>
          <Field label={t('usr.name')} required error={ne('display_name')}><Input aria-invalid={!!ne('display_name')} value={nu.display_name} onChange={e => setNu({ ...nu, display_name: e.target.value })} /></Field>
          <Field label={t('usr.email')} required hint={t('usr.emailHint')} error={ne('email')}><Input type="email" aria-invalid={!!ne('email')} value={nu.email} onChange={e => setNu({ ...nu, email: e.target.value })} /></Field>
          <Field label={t('usr.role')} info={t('info.userRole')} required error={ne('role_id')}><Select aria-invalid={!!ne('role_id')} value={nu.role_id} options={roleOptions} onChange={e => setNu({ ...nu, role_id: e.target.value })} /></Field>
          <Field label={t('usr.staffRecord')} info={t('info.staffRecord')} hint={t('usr.staffHint')} error={ne('person_id')}><Lookup label={t('usr.staffRecord')} value={nu.person_id} allLabel={t('usr.noStaff')} options={peopleFor(nu.display_name.trim(), nu.person_id)} onChange={v => setNu({ ...nu, person_id: v })}
            createLabel={t('usr.createStaff')} onCreate={() => setNu({ ...nu, person_id: NEW })} /></Field>
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <Button onClick={addUser}>{busy ? t('common.saving') : t('usr.saveNew')}</Button>
            <Button variant="quiet" onClick={() => { setAdding(false); setNu(blank); setNuErr({}) }}>{t('common.cancel')}</Button>
          </div>
        </fieldset>
      )}

      <div className="max-w-sm"><Field label={t('cas.search')}><SearchInput placeholder={t('usr.searchPlaceholder')} value={q} onChange={e => setQ(e.target.value)} /></Field></div>
      {anchor}
      <ul className="space-y-3" data-config-rows>
        {pageRows.map(u => {
          const d = drafts[u.id], self = u.id === me
          return (
            <li key={u.id} className="grid gap-3 rounded-lg border border-line bg-white p-4 md:grid-cols-[1fr_11rem_10rem_14rem] md:items-end">
              <div className="min-w-0">
                <p className="truncate font-medium">{u.display_name}{self && <span className="text-ink-soft"> {t('usr.you')}</span>}</p>
                <p className="truncate text-[13px] text-ink-soft">{u.email ?? '—'} · {u.auth_user_id ? t('usr.signedIn') : t('usr.notYet')}</p>
                {JSON.stringify(d) !== JSON.stringify(start[u.id]) && <Badge value="draft" label={t('adm.unsaved')} />}
              </div>
              <Field label={t('usr.role')}><Select aria-label={`${t('usr.role')}, ${u.display_name}`} disabled={!canEdit || self} value={d.role_id} placeholder={t('usr.noRole')} options={roleOptions} onChange={e => set(u.id, 'role_id', e.target.value)} /></Field>
              <Field label={t('f.status')}><Select aria-label={`${t('f.status')}, ${u.display_name}`} disabled={!canEdit || self} value={d.status} options={[{ value: 'active', label: t('usr.active') }, { value: 'suspended', label: t('usr.suspended') }]} onChange={e => set(u.id, 'status', e.target.value)} /></Field>
              <Field label={t('usr.staffRecord')}><Lookup label={`${t('usr.staffRecord')}, ${u.display_name}`} disabled={!canEdit} value={d.person_id} allLabel={t('usr.noStaff')} options={peopleFor(u.display_name, d.person_id)} onChange={v => set(u.id, 'person_id', v)}
                createLabel={canEdit && !d.person_id ? t('usr.createStaff') : undefined} onCreate={() => set(u.id, 'person_id', NEW)} /></Field>
            </li>
          )
        })}
      </ul>
      {pager}
      {canEdit && (
        <div className="sticky bottom-0 -mx-4 flex gap-3 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur">
          <Button onClick={save} disabled={!changed.length || busy}>{busy ? t('common.saving') : t('usr.saveChanges', { n: changed.length })}</Button>
        </div>
      )}
    </section>
  )
}
