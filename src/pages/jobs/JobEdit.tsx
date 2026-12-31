import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useSession } from '../../lib/session'
import { useAllowedValues, useSetup } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { saveRows, useRows, uuid } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { useUnsavedForm } from '../../lib/unsaved'
import { isEmployer, openingForm, openingSchema, saveOpening, type Employer, type Opening, type OpeningForm } from '../../lib/jobs'
import { Button, ButtonLink, Field, Input, Notice, Section, Select, Textarea } from '../../components/ui'
import { Lookup } from '../../components/Lookup'

/** Add a job opening, or change one (/jobs/:jobId/edit). */
export function JobEdit() {
  const { jobId } = useParams()
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const t = useT()
  const jobs = useRows<Opening>('job_opening', { id: jobId ?? '' }, { enabled: !!jobId })
  const { access, isLoading } = useModuleAccess()
  if (isLoading || jobs.isLoading) return <p>{t('common.loading')}</p>
  if (access('livelihood') !== 'editable') return <Notice kind="error">{access('livelihood') === 'hidden' ? t('mod.noAccess') : t('mod.readOnly')}</Notice>
  const job = jobId ? jobs.data?.[0] ?? null : null
  if (jobId && !job) return <Notice kind="error">{t('job.notFound')}</Notice>
  return <Form key={job?.id ?? 'new'} job={job} clientId={client_id!} />
}

function Form({ job, clientId }: { job: Opening | null; clientId: string }) {
  const { lang } = useLang()
  const t = useT()
  const nav = useNavigate()
  const setup = useSetup(clientId)
  const av = useAllowedValues(['employment_type', 'job_opening_status'], lang)
  const orgs = useRows<Employer>('organisation', { client_id: clientId })
  const [f, setF] = useState<OpeningForm>(() => openingForm(job))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { bind, saved } = useUnsavedForm()
  const set = (k: keyof OpeningForm) => (v: string) => setF(x => ({ ...x, [k]: v }))
  if (av.isLoading || orgs.isLoading) return <p>{t('common.loading')}</p>
  const employers = (orgs.data ?? []).filter(o => isEmployer(o) && (o.status !== 'closed' || o.id === job?.employer_organisation_id))
  const e = (k: string) => errors[k] ? t(errors[k]) : undefined

  async function submit(ev: React.FormEvent) {
    ev.preventDefault(); setSaveError(null)
    const r = openingSchema.safeParse(f)
    const errs: Record<string, string> = {}
    if (!r.success) for (const i of r.error.issues) errs[String(i.path[0])] ??= i.message
    setErrors(errs); if (Object.keys(errs).length) { document.querySelector<HTMLElement>('[aria-invalid=true]')?.focus(); return }
    setBusy(true)
    try {
      const id = await saveOpening(r.data!, job, { clientId, programId: setup.data?.programs[0]?.id ?? null })
      saved(); nav(`/jobs/${id}?saved=1`)
    } catch (x: any) { setSaveError(x.message ?? String(x)) } finally { setBusy(false) }
  }

  return (
    <form noValidate onSubmit={submit} {...bind} className="mx-auto max-w-3xl space-y-4">
      <p><Link to={job ? `/jobs/${job.id}` : '/jobs'} className="text-forest underline-offset-2 hover:underline">{job ? t('job.backToJob') : t('job.back')}</Link></p>
      <div><h1 className="text-2xl font-bold">{job ? t('job.editTitle', { title: job.title }) : t('nav.addJob')}</h1><p className="text-ink-soft">{t('job.formSub')}</p></div>
      {employers.length === 0 && <Notice kind="error">{t('job.noEmployers')}</Notice>}
      <fieldset disabled={busy} className="space-y-4">
        <Section title={t('job.theJob')}>
          <div>
            <Field label={t('job.employer')} required error={e('employer_organisation_id')}>
              <Lookup label={t('job.employer')} invalid={!!e('employer_organisation_id')} value={f.employer_organisation_id} options={employers.map(o => ({ value: o.id, label: o.name }))} onChange={set('employer_organisation_id')} />
            </Field>
            <NewEmployer clientId={clientId} names={(orgs.data ?? []).map(o => o.name)} onAdded={id => { set('employer_organisation_id')(id); setErrors(({ employer_organisation_id: _, ...rest }) => rest) }} />
          </div>
          <Field label={t('job.jobTitle')} required error={e('title')}><Input aria-invalid={!!e('title')} value={f.title} onChange={ev => set('title')(ev.target.value)} /></Field>
          <Field label={t('job.role')} hint={t('job.roleHint')}><Input value={f.job_role} onChange={ev => set('job_role')(ev.target.value)} /></Field>
          <Field label={t('job.type')} info={t('info.employmentType')} required error={e('employment_type')}><Select aria-invalid={!!e('employment_type')} value={f.employment_type} options={av.options('employment_type')} onChange={ev => set('employment_type')(ev.target.value)} /></Field>
          <Field label={t('job.places')} info={t('info.places')} required error={e('openings_count')}><Input inputMode="numeric" aria-invalid={!!e('openings_count')} value={f.openings_count} onChange={ev => set('openings_count')(ev.target.value.replace(/\D/g, ''))} /></Field>
          <Field label={t('f.status')} info={t('info.jobStatus')}><Select value={f.status} options={av.options('job_opening_status')} onChange={ev => set('status')(ev.target.value)} /></Field>
        </Section>
        <Section title={t('job.payAndDates')}>
          <Field label={t('job.payMin')} amount={f.monthly_pay_min} error={e('monthly_pay_min')}><Input inputMode="numeric" aria-invalid={!!e('monthly_pay_min')} value={f.monthly_pay_min} onChange={ev => set('monthly_pay_min')(ev.target.value.replace(/\D/g, ''))} /></Field>
          <Field label={t('job.payMax')} amount={f.monthly_pay_max} error={e('monthly_pay_max')}><Input inputMode="numeric" aria-invalid={!!e('monthly_pay_max')} value={f.monthly_pay_max} onChange={ev => set('monthly_pay_max')(ev.target.value.replace(/\D/g, ''))} /></Field>
          <Field label={t('job.openedOn')} required error={e('opened_on')}><Input type="date" aria-invalid={!!e('opened_on')} value={f.opened_on} onChange={ev => set('opened_on')(ev.target.value)} /></Field>
          <Field label={t('job.closesOn')} hint={t('job.closesHint')} error={e('closes_on')}><Input type="date" aria-invalid={!!e('closes_on')} min={f.opened_on} value={f.closes_on} onChange={ev => set('closes_on')(ev.target.value)} /></Field>
          <div className="sm:col-span-2"><Field label={t('job.requirements')} hint={t('job.requirementsHint')}><Textarea value={f.requirements} onChange={ev => set('requirements')(ev.target.value)} /></Field></div>
        </Section>
      </fieldset>
      {saveError && <Notice kind="error">{t('adm.saveError', { msg: saveError })}</Notice>}
      <div className="sticky bottom-0 -mx-4 flex gap-3 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur">
        <Button type="submit" disabled={busy}>{busy ? t('common.saving') : t('job.save')}</Button>
        <ButtonLink to={job ? `/jobs/${job.id}` : '/jobs'} variant="quiet">{t('common.cancel')}</ButtonLink>
      </div>
    </form>
  )
}

/** Add an employer without leaving the job form; it is picked straight away. */
function NewEmployer({ clientId, names, onAdded }: { clientId: string; names: string[]; onAdded: (id: string) => void }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [sector, setSector] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function add() {
    const n = name.trim()
    if (!n) { setErr(t('v.name')); return }
    if (names.some(x => x.trim().toLowerCase() === n.toLowerCase())) { setErr(t('job.employerExists')); return }
    setBusy(true); setErr(null)
    try {
      const id = uuid()
      await saveRows([{ table: 'organisation', op: 'insert', row: { id, client_id: clientId, name: n, sector: sector.trim() || null, org_type: 'company', roles: ['employer'], status: 'active', source_system: 'app' } }])
      onAdded(id); setOpen(false); setName(''); setSector('')
    } catch (x: any) { setErr(t('adm.saveError', { msg: x.message ?? String(x) })) } finally { setBusy(false) }
  }
  if (!open) return <Button variant="link" onClick={() => setOpen(true)}>{t('job.newEmployer')}</Button>
  return (
    <div className="mt-2 space-y-3 rounded-md border border-line bg-paper p-3" role="group" aria-label={t('job.newEmployer')}>
      <Field label={t('adm.name')} required error={err ?? undefined}><Input autoFocus aria-invalid={!!err} value={name} onChange={ev => { setName(ev.target.value); setErr(null) }} /></Field>
      <Field label={t('adm.sector')} hint={t('adm.sectorHint')}><Input value={sector} onChange={ev => setSector(ev.target.value)} /></Field>
      <div className="flex gap-3">
        <Button onClick={add} disabled={busy}>{busy ? t('common.saving') : t('job.saveEmployer')}</Button>
        <Button variant="quiet" onClick={() => { setOpen(false); setErr(null) }}>{t('common.cancel')}</Button>
      </div>
    </div>
  )
}
