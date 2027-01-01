import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ids } from '../lib/supabase'
import { useSession } from '../lib/session'
import { fmtDate, useAllowedValues, useSetup } from '../lib/data'
import { useLang } from '../lib/lang'
import { useT } from '../lib/i18n'
import { updateEnrollment, type EnrollmentForm, type Existing } from '../lib/enrollment'
import { EnrollmentFields } from '../components/EnrollmentFields'
import { Badge, Notice } from '../components/ui'
import { OFFLINE, useHasSynced } from '../lib/powersync'
import { loadParticipantLocal } from '../lib/local'
import { AuditInfo } from '../components/AuditInfo'
import { useModuleAccess } from '../lib/modules'

async function loadParticipant(personId: string) {
  if (OFFLINE) return loadParticipantLocal(personId)
  const [person, rel, enr] = await Promise.all([
    ids().from('person').select('id, external_id, gender, birth_year, site_id, created_at, created_by, updated_at, last_updated_by, person_pii(full_name, date_of_birth, address, disability_status)').eq('id', personId).maybeSingle(),
    ids().from('person_relationship').select('id, relationship_type, related:related_person_id(id, person_pii(full_name, phone))').eq('person_id', personId).eq('is_primary_caregiver', true).limit(1).maybeSingle(),
    ids().from('enrollment').select('id, time_period_id, grade, stage, status, enrolled_on, exited_on, exit_reason, consent_given, consent_on, consent_by, cohort_id, time_period:time_period_id(name), enrollment_status_change(field, from_value, to_value, changed_on, reason, created_at)')
      .eq('person_id', personId).eq('role', 'beneficiary').order('enrolled_on', { ascending: false }),
  ])
  for (const r of [person, rel, enr]) if (r.error) throw new Error(r.error.message)
  return { person: person.data as any, rel: rel.data as any, enrollments: (enr.data ?? []) as any[] }
}

function useSynced() {
  if (!OFFLINE) return true
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return useHasSynced()
}

/** A participant's record. `personId` and `inPanel` are set when it opens in the side panel over the list. */
export function Participant({ personId: given, inPanel }: { personId?: string; inPanel?: boolean } = {}) {
  const { personId: fromUrl = '' } = useParams()
  const personId = given ?? fromUrl
  const [params] = useSearchParams()
  const { appUser } = useSession()
  const { lang } = useLang()
  const t = useT()
  const setup = useSetup(appUser?.client_id)
  const av = useAllowedValues(['enrollment_status', 'enrollment_stage'], lang)
  const qc = useQueryClient()
  const { access } = useModuleAccess()
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(params.get('saved'))
  // Re-read the device copy once the first download finishes, so a page opened mid-download fills in.
  const synced = useSynced()
  const q = useQuery({ queryKey: ['participant', personId, synced], queryFn: () => loadParticipant(personId) })

  if (q.isPending || setup.isLoading) return <p>{t('common.loading')}</p>
  if (q.error) return <Notice kind="error">{t('person.loadError', { msg: q.error.message })}</Notice>
  if (!q.data?.person) return <Notice kind="error">{t('person.notFound')}</Notice>
  const { person, rel, enrollments } = q.data
  const year = setup.data!.currentYear!
  const current = enrollments.find(e => e.time_period_id === year.id)
  const pii = person.person_pii ?? {}

  const defaults: EnrollmentForm | null = current ? {
    full_name: pii.full_name ?? '', gender: person.gender ?? '', date_of_birth: pii.date_of_birth ?? '', external_id: person.external_id ?? '',
    address: pii.address ?? '', disability_status: pii.disability_status ?? '',
    guardian_name: rel?.related?.person_pii?.full_name ?? '', guardian_relationship: rel?.relationship_type ?? '', guardian_phone: rel?.related?.person_pii?.phone ?? '',
    site_id: person.site_id ?? '', grade: current.grade ?? '', stage: current.stage, status: current.status,
    enrolled_on: current.enrolled_on ?? '', exited_on: current.exited_on ?? '', exit_reason: current.exit_reason ?? '',
    consent_given: !!current.consent_given, consent_on: current.consent_on ?? '', consent_by: current.consent_by ?? '',
  } : null
  const existing: Existing | null = current ? { personId, enrollmentId: current.id, guardianId: rel?.related?.id ?? null, relationshipId: rel?.id ?? null, stage: current.stage, status: current.status } : null
  const history = enrollments.flatMap(e => (e.enrollment_status_change ?? []).map((c: any) => ({ ...c, year: e.time_period?.name })))
    .sort((a, b) => (b.changed_on + b.created_at).localeCompare(a.changed_on + a.created_at))

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {!inPanel && <p><Link to="/" className="text-forest underline-offset-2 hover:underline">{t('person.back')}</Link></p>}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{pii.full_name ?? t('common.unnamed')}</h1>
        {current && <Badge value={current.status} label={av.label('enrollment_status', current.status)} />}
      </div>
      <p className="text-ink-soft">{person.external_id ?? t('person.noId')}</p>
      {saved && <Notice kind="success">{saved === 'new' ? t('person.savedNew') : t('person.saved')}</Notice>}

      {defaults && existing ? (
        <EnrollmentFields key={JSON.stringify(defaults)} mode="edit" canEdit={access('core') === 'editable'} defaults={defaults} sites={setup.data!.sites} cohorts={setup.data!.cohorts} yearId={year.id} error={error}
          onSubmit={async v => {
            setError(null); setSaved(null)
            try {
              await updateEnrollment(v, existing, { clientId: appUser!.client_id, yearId: year.id, cohorts: setup.data!.cohorts })
              await Promise.all([qc.invalidateQueries({ queryKey: ['participant', personId] }), qc.invalidateQueries({ queryKey: ['enrollments'] })])
              setSaved('edit'); window.scrollTo({ top: 0 })
            } catch (e: any) { setError(e.message) }
          }} />
      ) : <Notice>{t('person.notThisYear', { year: year.name })}</Notice>}

      <section className="rounded-lg border border-line bg-white p-4 sm:p-5">
        <h2 className="mb-3 text-base font-semibold">{t('person.history')}</h2>
        <ol className="space-y-2">
          {enrollments.map(e => (
            <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px]">
              <span className="font-medium tabular-nums">{e.time_period?.name}</span>
              <span>{t('common.grade', { g: e.grade ?? '' })}</span>
              <Badge value={e.status} label={av.label('enrollment_status', e.status)} />
              {e.exit_reason && <span className="text-ink-soft">{e.exit_reason}</span>}
            </li>
          ))}
        </ol>
        {history.length > 0 && <>
          <h3 className="mb-2 mt-5 text-sm font-semibold">{t('person.changes')}</h3>
          <ol className="space-y-1 text-[14px] text-ink-soft">
            {history.map((h, i) => (
              <li key={i}><span className="tabular-nums">{fmtDate(h.changed_on)}</span> · {h.year} · {h.field === 'stage' ? t('f.stage') : t('f.status')}{' '}
                {h.from_value ? `${av.label(`enrollment_${h.field}`, h.from_value)} → ` : ''}{av.label(`enrollment_${h.field}`, h.to_value)}{h.reason ? ` (${h.reason})` : ''}</li>
            ))}
          </ol>
        </>}
      </section>
      <AuditInfo row={person} />
    </div>
  )
}
