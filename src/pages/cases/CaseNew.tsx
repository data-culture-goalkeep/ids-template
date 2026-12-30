import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useSession } from '../../lib/session'
import { useAllowedValues, useEnrollments, useSetup } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { useUnsavedForm } from '../../lib/unsaved'
import { todayIso, useRows } from '../../lib/store'
import { useSetting } from '../../lib/settings'
import { useModuleAccess } from '../../lib/modules'
import { openCase, openCaseSchema, staffOptions, type Case, type OpenCaseForm, type StaffUser } from '../../lib/cases'
import { Button, ButtonLink, Field, Input, Notice, Section, Select, Textarea } from '../../components/ui'
import { Lookup } from '../../components/Lookup'

const plusDays = (iso: string, n: number) => { const d = new Date(iso); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA') }

export function CaseNew() {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const t = useT()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const setup = useSetup(client_id)
  const year = setup.data?.currentYear
  const av = useAllowedValues(['case_type', 'risk_level'], lang)
  const enr = useEnrollments(client_id, year?.id)
  const cases = useRows<Case>('case', { client_id }, { enabled: !!client_id })
  const users = useRows<StaffUser>('app_user', { client_id }, { enabled: !!client_id })
  const { access, isLoading } = useModuleAccess()
  const firstDays = useSetting<number>('cases.first_follow_up_days', 7)
  const [form, setForm] = useState<OpenCaseForm>({ person_id: params.get('person') ?? '', case_type: '', risk_level: '', opened_on: todayIso(), summary: '', owner_user_id: appUser?.id ?? '', next_due: plusDays(todayIso(), 7) })
  // The setting arrives after the first render: apply it unless someone has already changed the date.
  const [touchedDue, setTouchedDue] = useState(false)
  useEffect(() => { if (!touchedDue) setForm(f => ({ ...f, next_due: firstDays ? plusDays(f.opened_on, firstDays) : '' })) }, [firstDays, touchedDue])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { bind, guard, saved } = useUnsavedForm()
  const set = (k: keyof OpenCaseForm) => (v: string) => setForm(f => ({ ...f, [k]: v }))

  const students = useMemo(() => (enr.data ?? []).filter(e => e.status === 'active').map(e => ({
    value: e.person.id, label: e.person.person_pii?.full_name ?? t('common.unnamed'),
    hint: [e.person.external_id, setup.data?.cohorts.find(c => c.id === e.cohort_id)?.name].filter(Boolean).join(' · '),
  })).sort((a, b) => a.label.localeCompare(b.label)), [enr.data, setup.data, t])
  const already = (cases.data ?? []).find(c => c.person_id === form.person_id && c.status !== 'closed')

  if (isLoading || setup.isLoading || av.isLoading) return <p>{t('common.loading')}</p>
  if (access('case') !== 'editable') return <Notice kind="error">{access('case') === 'hidden' ? t('mod.noAccess') : t('mod.readOnly')}</Notice>
  const e = (k: string) => errors[k] ? t(errors[k]) : undefined

  async function submit(ev: React.FormEvent) {
    ev.preventDefault(); setSaveError(null)
    const r = openCaseSchema.safeParse(form)
    const errs: Record<string, string> = {}
    if (!r.success) for (const i of r.error.issues) errs[String(i.path[0])] ??= i.message
    setErrors(errs)
    if (!r.success) { document.querySelector<HTMLElement>('[aria-invalid=true]')?.focus(); return }
    const en = enr.data?.find(x => x.person.id === form.person_id)
    const cohort = setup.data?.cohorts.find(c => c.id === en?.cohort_id)
    setBusy(true)
    try {
      const id = await openCase(r.data, { clientId: client_id!, cohortId: cohort?.id ?? null, siteId: cohort?.site_id ?? en?.person.site_id ?? null })
      saved()
      nav(`/cases/${id}?saved=1`)
    } catch (x: any) { setSaveError(x.message ?? String(x)) } finally { setBusy(false) }
  }

  return (
    <form noValidate onSubmit={submit} {...bind} className="mx-auto max-w-3xl space-y-4">
      {guard}
      <p><Link to="/cases" className="text-forest underline-offset-2 hover:underline">{t('cas.back')}</Link></p>
      <div>
        <h1 className="text-2xl font-bold">{t('nav.openCase')}</h1>
        <p className="text-ink-soft">{t('cas.newSub')}</p>
      </div>
      <fieldset disabled={busy} className="space-y-4">
        <Section title={t('cas.who')}>
          <Field label={t('f.student')} required error={e('person_id')}>
            <Lookup label={t('f.student')} invalid={!!e('person_id')} value={form.person_id} options={students} placeholder={t('cas.findStudent')} onChange={set('person_id')} />
          </Field>
          {already && <div className="sm:col-span-2"><Notice>{t('cas.alreadyOpen')} <Link className="underline" to={`/cases/${already.id}`}>{t('ses.openIt')}</Link></Notice></div>}
        </Section>
        <Section title={t('cas.concern')}>
          <Field label={t('f.caseType')} required error={e('case_type')}>
            <Select aria-invalid={!!e('case_type')} value={form.case_type} placeholder={t('common.choose')} options={av.options('case_type')} onChange={ev => set('case_type')(ev.target.value)} />
          </Field>
          <Field label={t('f.risk')} info={t('info.risk')} required error={e('risk_level')}>
            <Select aria-invalid={!!e('risk_level')} value={form.risk_level} placeholder={t('common.choose')} options={av.options('risk_level')} onChange={ev => set('risk_level')(ev.target.value)} />
          </Field>
          <Field label={t('f.openedOn')} required error={e('opened_on')}>
            <Input type="date" aria-invalid={!!e('opened_on')} max={todayIso()} value={form.opened_on} onChange={ev => set('opened_on')(ev.target.value)} />
          </Field>
          <Field label={t('f.owner')} info={t('info.owner')} required hint={t('cas.ownerHint')} error={e('owner_user_id')}>
            <Lookup label={t('f.owner')} invalid={!!e('owner_user_id')} value={form.owner_user_id} options={staffOptions(users.data)} onChange={set('owner_user_id')} />
          </Field>
          <Field label={t('f.firstFollowUp')} hint={t('cas.firstFollowUpHint')} error={e('next_due')}>
            <Input type="date" aria-invalid={!!e('next_due')} min={form.opened_on} value={form.next_due} onChange={ev => { setTouchedDue(true); set('next_due')(ev.target.value) }} />
          </Field>
          <div className="sm:col-span-2">
            <Field label={t('f.summary')} required hint={t('cas.summaryHint')} error={e('summary')}>
              <Textarea aria-invalid={!!e('summary')} rows={4} value={form.summary} onChange={ev => set('summary')(ev.target.value)} />
            </Field>
          </div>
        </Section>
      </fieldset>
      {saveError && <Notice kind="error">{t('cas.saveError', { msg: saveError })}</Notice>}
      <div className="sticky bottom-0 -mx-4 flex gap-3 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur">
        <Button type="submit" disabled={busy}>{busy ? t('common.saving') : t('nav.openCase')}</Button>
        <ButtonLink to="/cases" variant="quiet">{t('common.cancel')}</ButtonLink>
      </div>
    </form>
  )
}
