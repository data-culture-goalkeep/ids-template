import { useEffect, useMemo } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useUnsavedChanges } from '../lib/unsaved'
import { zodResolver } from '@hookform/resolvers/zod'
import { enrollmentSchema, type EnrollmentForm } from '../lib/enrollment'
import { useAllowedValues, type Cohort, type Site } from '../lib/data'
import { useLang } from '../lib/lang'
import { useT } from '../lib/i18n'
import { Button, Field, Input, Notice, Section, Select } from './ui'
import { EditButton, useReadMode } from './ReadMode'
import { Lookup } from './Lookup'

const LISTS = ['gender', 'disability_status', 'relationship_type', 'enrollment_stage', 'enrollment_status', 'consent_by']

type Props = {
  defaults: EnrollmentForm; sites: Site[]; cohorts: Cohort[]; yearId: string; mode: 'new' | 'edit'
  onSubmit: (v: EnrollmentForm) => Promise<void>; error?: string | null
  /** false for roles that can only view participants: no Edit button */
  canEdit?: boolean
}

/** Waits for the dropdown choices, so saved values show as selected when the form opens. */
export function EnrollmentFields(props: Props) {
  const { lang } = useLang()
  const av = useAllowedValues(LISTS, lang)
  const t = useT()
  if (av.isLoading) return <p className="text-ink-soft">{t('common.loading')}</p>
  if (av.error) return <Notice kind="error">{t('form.choicesError', { msg: av.error.message })}</Notice>
  return <Form {...props} av={av} />
}

function Form({ defaults, sites, cohorts, yearId, mode, onSubmit, error, av, canEdit = true }: Props & { av: ReturnType<typeof useAllowedValues> }) {
  const { register, control, handleSubmit, watch, setValue, reset, formState: { errors, isSubmitting, isDirty } } =
    useForm<EnrollmentForm>({ resolver: zodResolver(enrollmentSchema), defaultValues: defaults })
  const t = useT()
  // An enrolled participant opens for reading; Edit turns the fields into the form. Enrolling someone new starts in the form.
  const rm = useReadMode(mode === 'new')
  const reading = !rm.editing
  const site = watch('site_id'), status = watch('status'), consent = watch('consent_given')
  const { guard, allow } = useUnsavedChanges(isDirty && !isSubmitting)
  // Saving may move to another page; let that through, then guard again if the save didn't succeed.
  const submit = async (v: EnrollmentForm) => { allow(); try { await onSubmit(v) } finally { allow(false) } }

  const grades = useMemo(() => [...new Set(cohorts.filter(c => c.site_id === site && c.time_period_id === yearId).map(c => c.grade).filter(Boolean) as string[])]
    .sort().map(g => ({ value: g, label: t('common.grade', { g }) })), [cohorts, site, yearId, t])
  useEffect(() => { if (site && grades.length && !grades.some(g => g.value === watch('grade'))) setValue('grade', '') }, [site]) // eslint-disable-line

  const e = (k: keyof EnrollmentForm) => { const m = errors[k]?.message as string | undefined; return m ? t(m) : undefined }
  const relationshipOptions = av.options('relationship_type').filter(o => ['mother', 'father', 'guardian', 'caregiver', 'other'].includes(o.value))
  const stageOptions = av.options('enrollment_stage').filter(o => o.value !== 'lead')
  const statusOptions = mode === 'new' ? av.options('enrollment_status').filter(o => o.value === 'active') : av.options('enrollment_status')

  return (
    <form noValidate onSubmit={handleSubmit(submit)} ref={rm.root as unknown as React.RefObject<HTMLFormElement>} data-readmode={reading ? '' : undefined} className="space-y-4">
      {guard}
      {mode === 'edit' && reading && <div className="flex justify-end"><EditButton show={canEdit} onEdit={rm.edit} /></div>}
      <fieldset disabled={reading} className="min-w-0 space-y-4">
      <Section title={t('form.participant')}>
        <Field label={t('f.fullName')} required error={e('full_name')}><Input autoComplete="off" aria-invalid={!!e('full_name')} {...register('full_name')} /></Field>
        <Field label={t('f.externalId')} hint={t('f.externalIdHint')} error={e('external_id')}><Input {...register('external_id')} /></Field>
        <Field label={t('f.gender')} required error={e('gender')}><Select aria-invalid={!!e('gender')} placeholder={t('common.choose')} options={av.options('gender')} {...register('gender')} /></Field>
        <Field label={t('f.dob')} required error={e('date_of_birth')}><Input type="date" aria-invalid={!!e('date_of_birth')} {...register('date_of_birth')} /></Field>
        <Field label={t('f.address')} error={e('address')}><Input {...register('address')} /></Field>
        <Field label={t('f.disability')} error={e('disability_status')}><Select placeholder={t('f.notRecorded')} options={av.options('disability_status')} {...register('disability_status')} /></Field>
      </Section>

      <Section title={t('form.guardian')}>
        <Field label={t('f.guardianName')} hint={t('f.guardianHint')} error={e('guardian_name')}><Input aria-invalid={!!e('guardian_name')} {...register('guardian_name')} /></Field>
        <Field label={t('f.relationship')} error={e('guardian_relationship')}><Select aria-invalid={!!e('guardian_relationship')} placeholder={t('common.choose')} options={relationshipOptions} {...register('guardian_relationship')} /></Field>
        <Field label={t('f.phone')} hint={t('f.phoneHint')} error={e('guardian_phone')}><Input inputMode="numeric" maxLength={10} aria-invalid={!!e('guardian_phone')} {...register('guardian_phone')} /></Field>
      </Section>

      <Section title={t('form.enrollment')}>
        <Field label={t('f.site')} required error={e('site_id')}>
          <Controller control={control} name="site_id" render={({ field }) => (
            <Lookup label={t('f.site')} invalid={!!e('site_id')} value={field.value ?? ''} onChange={v => { field.onChange(v); field.onBlur() }} options={sites.map(s => ({ value: s.id, label: s.name }))} />)} />
        </Field>
        <Field label={t('f.grade')} required error={e('grade')} hint={site && !grades.length ? t('f.noGroups') : undefined}>
          <Select aria-invalid={!!e('grade')} placeholder={site ? t('common.choose') : t('f.chooseSchoolFirst')} disabled={!site} options={grades} {...register('grade')} /></Field>
        <Field label={t('f.stage')} required error={e('stage')}><Select options={stageOptions} {...register('stage')} /></Field>
        <Field label={t('f.enrolledOn')} error={e('enrolled_on')}><Input type="date" aria-invalid={!!e('enrolled_on')} {...register('enrolled_on')} /></Field>
        {mode === 'edit' && <Field label={t('f.status')} required error={e('status')}><Select options={statusOptions} {...register('status')} /></Field>}
        {status !== 'active' && <>
          <Field label={t('f.exitedOn')} required error={e('exited_on')}><Input type="date" aria-invalid={!!e('exited_on')} {...register('exited_on')} /></Field>
          <Field label={t('f.reason')} required={status === 'dropped_out'} error={e('exit_reason')}><Input aria-invalid={!!e('exit_reason')} {...register('exit_reason')} /></Field>
        </>}
      </Section>

      <Section title={t('form.consent')}>
        <div className="sm:col-span-2">
          <label className="flex min-h-11 items-start gap-3">
            <input type="checkbox" className="mt-1 size-5 accent-[var(--color-forest)]" aria-invalid={!!e('consent_given')} {...register('consent_given')} />
            <span>{t('f.consentText')}</span>
          </label>
          {e('consent_given') && <span role="alert" className="mt-1 block text-[13px] text-alert">{e('consent_given')}</span>}
        </div>
        {consent && <>
          <Field label={t('f.consentBy')} required error={e('consent_by')}><Select aria-invalid={!!e('consent_by')} options={av.options('consent_by')} {...register('consent_by')} /></Field>
          <Field label={t('f.consentOn')} required error={e('consent_on')}><Input type="date" aria-invalid={!!e('consent_on')} {...register('consent_on')} /></Field>
        </>}
      </Section>
      </fieldset>

      {Object.keys(errors).length > 0 && <Notice kind="error">{t('form.fix')}</Notice>}
      {error && <Notice kind="error">{t('form.saveError', { msg: error })}</Notice>}
      {!reading && <div className="sticky bottom-0 -mx-4 flex justify-end gap-3 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        <Button type="submit" disabled={isSubmitting || (mode === 'edit' && !isDirty)}>
          {isSubmitting ? t('form.saving') : mode === 'new' ? t('form.enroll') : t('form.save')}
        </Button>
        {mode === 'edit' && <Button type="button" variant="quiet" onClick={() => { reset(defaults); rm.view() }}>{t('common.cancel')}</Button>}
      </div>}
    </form>
  )
}
