import { useEffect, useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { enrollmentSchema, type EnrollmentForm } from '../lib/enrollment'
import { useAllowedValues, type Cohort, type Site } from '../lib/data'
import { useLang } from '../lib/lang'
import { Button, Field, Input, Notice, Section, Select } from './ui'

const LISTS = ['gender', 'disability_status', 'relationship_type', 'enrollment_stage', 'enrollment_status', 'consent_by']

type Props = {
  defaults: EnrollmentForm; sites: Site[]; cohorts: Cohort[]; yearId: string; mode: 'new' | 'edit'
  onSubmit: (v: EnrollmentForm) => Promise<void>; error?: string | null
}

/** Waits for the dropdown choices, so saved values show as selected when the form opens. */
export function EnrollmentFields(props: Props) {
  const { lang } = useLang()
  const av = useAllowedValues(LISTS, lang)
  if (av.isLoading) return <p className="text-ink-soft">Loading…</p>
  if (av.error) return <Notice kind="error">Couldn’t load the form’s choices: {av.error.message}</Notice>
  return <Form {...props} av={av} />
}

function Form({ defaults, sites, cohorts, yearId, mode, onSubmit, error, av }: Props & { av: ReturnType<typeof useAllowedValues> }) {
  const { register, handleSubmit, watch, setValue, formState: { errors, isSubmitting, isDirty } } =
    useForm<EnrollmentForm>({ resolver: zodResolver(enrollmentSchema), defaultValues: defaults })
  const site = watch('site_id'), status = watch('status'), consent = watch('consent_given')

  const grades = useMemo(() => [...new Set(cohorts.filter(c => c.site_id === site && c.time_period_id === yearId).map(c => c.grade).filter(Boolean) as string[])]
    .sort().map(g => ({ value: g, label: `Grade ${g}` })), [cohorts, site, yearId])
  useEffect(() => { if (site && grades.length && !grades.some(g => g.value === watch('grade'))) setValue('grade', '') }, [site]) // eslint-disable-line

  const e = (k: keyof EnrollmentForm) => errors[k]?.message as string | undefined
  const relationshipOptions = av.options('relationship_type').filter(o => ['mother', 'father', 'guardian', 'caregiver', 'other'].includes(o.value))
  const stageOptions = av.options('enrollment_stage').filter(o => o.value !== 'lead')
  const statusOptions = mode === 'new' ? av.options('enrollment_status').filter(o => o.value === 'active') : av.options('enrollment_status')

  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <Section title="Participant">
        <Field label="Full name" required error={e('full_name')}><Input autoComplete="off" aria-invalid={!!e('full_name')} {...register('full_name')} /></Field>
        <Field label="Participant ID" hint="Optional. Your own ID, if you use one" error={e('external_id')}><Input {...register('external_id')} /></Field>
        <Field label="Gender" required error={e('gender')}><Select aria-invalid={!!e('gender')} placeholder="Choose" options={av.options('gender')} {...register('gender')} /></Field>
        <Field label="Date of birth" required error={e('date_of_birth')}><Input type="date" aria-invalid={!!e('date_of_birth')} {...register('date_of_birth')} /></Field>
        <Field label="Village or address" error={e('address')}><Input {...register('address')} /></Field>
        <Field label="Disability" error={e('disability_status')}><Select placeholder="Not recorded" options={av.options('disability_status')} {...register('disability_status')} /></Field>
      </Section>

      <Section title="Parent or guardian">
        <Field label="Name" hint="Needed for anyone under 18" error={e('guardian_name')}><Input aria-invalid={!!e('guardian_name')} {...register('guardian_name')} /></Field>
        <Field label="Relationship" error={e('guardian_relationship')}><Select aria-invalid={!!e('guardian_relationship')} placeholder="Choose" options={relationshipOptions} {...register('guardian_relationship')} /></Field>
        <Field label="Mobile number" hint="10 digits" error={e('guardian_phone')}><Input inputMode="numeric" maxLength={10} aria-invalid={!!e('guardian_phone')} {...register('guardian_phone')} /></Field>
      </Section>

      <Section title="Enrollment">
        <Field label="School or center" required error={e('site_id')}><Select aria-invalid={!!e('site_id')} placeholder="Choose" options={sites.map(s => ({ value: s.id, label: s.name }))} {...register('site_id')} /></Field>
        <Field label="Grade" required error={e('grade')} hint={site && !grades.length ? 'No groups set up for this school this year' : undefined}>
          <Select aria-invalid={!!e('grade')} placeholder={site ? 'Choose' : 'Choose a school first'} disabled={!site} options={grades} {...register('grade')} /></Field>
        <Field label="Stage" required error={e('stage')}><Select options={stageOptions} {...register('stage')} /></Field>
        <Field label="Enrollment date" error={e('enrolled_on')}><Input type="date" aria-invalid={!!e('enrolled_on')} {...register('enrolled_on')} /></Field>
        {mode === 'edit' && <Field label="Status" required error={e('status')}><Select options={statusOptions} {...register('status')} /></Field>}
        {status !== 'active' && <>
          <Field label="Date they left" required error={e('exited_on')}><Input type="date" aria-invalid={!!e('exited_on')} {...register('exited_on')} /></Field>
          <Field label="Reason" required={status === 'dropped_out'} error={e('exit_reason')}><Input aria-invalid={!!e('exit_reason')} {...register('exit_reason')} /></Field>
        </>}
      </Section>

      <Section title="Consent">
        <div className="sm:col-span-2">
          <label className="flex min-h-11 items-start gap-3">
            <input type="checkbox" className="mt-1 size-5 accent-[var(--color-forest)]" aria-invalid={!!e('consent_given')} {...register('consent_given')} />
            <span>Consent was given to record this person’s details for program participation and progress tracking.</span>
          </label>
          {e('consent_given') && <span role="alert" className="mt-1 block text-[13px] text-alert">{e('consent_given')}</span>}
        </div>
        {consent && <>
          <Field label="Given by" required error={e('consent_by')}><Select aria-invalid={!!e('consent_by')} options={av.options('consent_by')} {...register('consent_by')} /></Field>
          <Field label="Date given" required error={e('consent_on')}><Input type="date" aria-invalid={!!e('consent_on')} {...register('consent_on')} /></Field>
        </>}
      </Section>

      {Object.keys(errors).length > 0 && <Notice kind="error">Some answers need fixing. They are marked above.</Notice>}
      {error && <Notice kind="error">Couldn’t save: {error}</Notice>}
      <div className="sticky bottom-0 -mx-4 flex justify-end gap-3 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        <Button type="submit" disabled={isSubmitting || (mode === 'edit' && !isDirty)}>
          {isSubmitting ? 'Saving…' : mode === 'new' ? 'Enroll' : 'Save changes'}
        </Button>
      </div>
    </form>
  )
}
