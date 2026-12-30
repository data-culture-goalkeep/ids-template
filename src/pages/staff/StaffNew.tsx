import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useSession } from '../../lib/session'
import { useAllowedValues, useSetup } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { todayIso } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { useUnsavedForm } from '../../lib/unsaved'
import { addStaff, staffSchema, useStaff, type StaffForm, type StaffUser } from '../../lib/staff'
import { Button, ButtonLink, Field, Input, Notice, Section, Select } from '../../components/ui'
import { Lookup } from '../../components/Lookup'

/** Fields shared by adding and editing a staff member. Linking a sign-in is for admins, who manage users. */
export function StaffFields({ f, set, e, sites, users, gender, canLink }: {
  f: StaffForm; set: (k: keyof StaffForm) => (v: string) => void; e: (k: string) => string | undefined
  sites: { id: string; name: string }[]; users: StaffUser[]; gender: { value: string; label: string }[]; canLink: boolean
}) {
  const t = useT()
  return (
    <>
      <Section title={t('stf.details')}>
        <Field label={t('f.fullName')} required error={e('full_name')}><Input autoComplete="off" aria-invalid={!!e('full_name')} value={f.full_name} onChange={ev => set('full_name')(ev.target.value)} /></Field>
        <Field label={t('f.gender')}><Select value={f.gender} placeholder={t('f.notRecorded')} options={gender} onChange={ev => set('gender')(ev.target.value)} /></Field>
        <Field label={t('f.phone')} hint={t('f.phoneHint')} error={e('phone')}><Input inputMode="numeric" maxLength={10} aria-invalid={!!e('phone')} value={f.phone} onChange={ev => set('phone')(ev.target.value.replace(/\D/g, ''))} /></Field>
        <Field label={t('stf.email')} hint={t('stf.emailHint')} error={e('email')}><Input type="email" aria-invalid={!!e('email')} value={f.email} onChange={ev => set('email')(ev.target.value)} /></Field>
        <Field label={t('stf.baseSchool')} hint={t('stf.baseSchoolHint')}>
          <Lookup label={t('stf.baseSchool')} value={f.site_id} allLabel={t('stf.noBase')} options={sites.map(s => ({ value: s.id, label: s.name }))} onChange={set('site_id')} />
        </Field>
        <Field label={t('stf.joinedOn')} required error={e('joined_on')}><Input type="date" max={todayIso()} aria-invalid={!!e('joined_on')} value={f.joined_on} onChange={ev => set('joined_on')(ev.target.value)} /></Field>
      </Section>
      {canLink && (
        <Section title={t('stf.signInSection')}>
          <div className="sm:col-span-2">
            <Field label={t('stf.linkUser')} hint={t('stf.linkUserHint')}>
              <Lookup label={t('stf.linkUser')} value={f.user_id} allLabel={t('stf.noSignIn')} options={users.map(u => ({ value: u.id, label: u.display_name, hint: u.email ?? undefined }))} onChange={set('user_id')} />
            </Field>
          </div>
        </Section>
      )}
    </>
  )
}

export function StaffNew() {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const t = useT()
  const nav = useNavigate()
  const setup = useSetup(client_id)
  const av = useAllowedValues(['gender'], lang)
  const staff = useStaff(client_id)
  const { access, isLoading } = useModuleAccess()
  const [f, setF] = useState<StaffForm>({ full_name: '', phone: '', email: '', gender: '', site_id: '', joined_on: todayIso(), user_id: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { bind, saved } = useUnsavedForm()
  const set = (k: keyof StaffForm) => (v: string) => setF(x => ({ ...x, [k]: v }))

  if (isLoading || setup.isLoading || staff.isLoading || av.isLoading) return <p>{t('common.loading')}</p>
  if (access('staff') !== 'editable') return <Notice kind="error">{access('staff') === 'hidden' ? t('mod.noAccess') : t('mod.readOnly')}</Notice>
  const e = (k: string) => errors[k] ? t(errors[k]) : undefined
  // Sign-ins not yet tied to a staff record (the built-in system account never is).
  const free = staff.users.filter(u => !u.person_id && !u.attributes?.system && u.status === 'active')
  const dupe = (staff.data ?? []).find(m => m.active && m.name.trim().toLowerCase() === f.full_name.trim().toLowerCase())

  async function submit(ev: React.FormEvent) {
    ev.preventDefault(); setSaveError(null)
    const r = staffSchema.safeParse(f)
    const errs: Record<string, string> = {}
    if (!r.success) for (const i of r.error.issues) errs[String(i.path[0])] ??= i.message
    setErrors(errs)
    if (Object.keys(errs).length) { document.querySelector<HTMLElement>('[aria-invalid=true]')?.focus(); return }
    setBusy(true)
    try {
      const pid = await addStaff(r.data!, { clientId: client_id!, programId: setup.data?.programs[0]?.id ?? null })
      saved()
      nav(`/staff/${pid}?saved=1`)
    } catch (x: any) { setSaveError(x.message ?? String(x)) } finally { setBusy(false) }
  }

  return (
    <form noValidate onSubmit={submit} {...bind} className="mx-auto max-w-3xl space-y-4">
      <p><Link to="/staff" className="text-forest underline-offset-2 hover:underline">{t('stf.back')}</Link></p>
      <div><h1 className="text-2xl font-bold">{t('nav.addStaff')}</h1><p className="text-ink-soft">{t('stf.newSub')}</p></div>
      <fieldset disabled={busy} className="space-y-4">
        <StaffFields f={f} set={set} e={e} sites={setup.data!.sites} users={free} gender={av.options('gender')} canLink={access('admin') === 'editable'} />
      </fieldset>
      {dupe && <Notice>{t('stf.maybeDupe', { name: dupe.name })} <Link className="underline" to={`/staff/${dupe.person.id}`}>{t('stf.openThem')}</Link></Notice>}
      {saveError && <Notice kind="error">{t('adm.saveError', { msg: saveError })}</Notice>}
      <div className="sticky bottom-0 -mx-4 flex gap-3 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur">
        <Button type="submit" disabled={busy}>{busy ? t('common.saving') : t('stf.save')}</Button>
        <ButtonLink to="/staff" variant="quiet">{t('common.cancel')}</ButtonLink>
      </div>
    </form>
  )
}
