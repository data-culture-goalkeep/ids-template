import { useState } from 'react'
import { EditButton, useReadMode } from '../../components/ReadMode'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useSession } from '../../lib/session'
import { fmtDate, useAllowedValues, useSetup } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { todayIso, useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { useUnsavedForm } from '../../lib/unsaved'
import { addAssignment, assignmentSchema, endAssignment, isCurrent, overlaps, staffSchema, updateStaff, useStaff, type Assignment, type AssignmentForm, type StaffForm, type StaffMember, type StaffUser } from '../../lib/staff'
import { Badge, Button, Field, Input, Notice, Section, Select } from '../../components/ui'
import { Lookup } from '../../components/Lookup'
import { StaffFields } from './StaffNew'
import { AuditInfo } from '../../components/AuditInfo'

/** One staff member: their details, and where they work (now and before). `personId`/`inPanel` are set in the side panel. */
export function StaffDetail({ personId: given, inPanel }: { personId?: string; inPanel?: boolean } = {}) {
  const { personId: fromUrl = '' } = useParams()
  const personId = given ?? fromUrl
  const [params] = useSearchParams()
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const t = useT()
  const setup = useSetup(client_id)
  const av = useAllowedValues(['gender', 'assignment_role'], lang)
  const staff = useStaff(client_id)
  const subjects = useRows<{ id: string; name: string }>('subject', { client_id }, { enabled: !!client_id })
  const { access, isLoading } = useModuleAccess()
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(params.get('saved') ? { kind: 'success', text: t('stf.added') } : null)

  if (isLoading || setup.isLoading || staff.isLoading || av.isLoading) return <p>{t('common.loading')}</p>
  if (access('staff') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  const m = staff.data?.find(x => x.person.id === personId)
  if (!m) return <Notice kind="error">{t('stf.notFound')}</Notice>
  const canEdit = access('staff') === 'editable'
  const done = (text: string) => { setMsg({ kind: 'success', text }); window.scrollTo({ top: 0 }) }
  const fail = (x: unknown) => setMsg({ kind: 'error', text: t('adm.saveError', { msg: (x as Error)?.message ?? String(x) }) })
  const linkable = staff.users.filter(u => (!u.person_id || u.person_id === m.person.id) && !u.attributes?.system && u.status === 'active')

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {!inPanel && <p><Link to="/staff" className="text-forest underline-offset-2 hover:underline">{t('stf.back')}</Link></p>}
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold">{m.name || t('common.unnamed')}</h1>
          <p className="text-ink-soft">{m.user ? t('stf.signsInAs', { name: m.user.display_name }) : t('stf.noSignInYet')}</p>
        </div>
        <Badge value={m.active ? 'active' : 'inactive'} label={m.active ? t('stf.active') : t('stf.left')} />
      </div>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      {!canEdit && <Notice>{t('mod.readOnly')}</Notice>}
      <Assignments key={m.assignments.map(a => a.id + a.end_date).join()} m={m} canEdit={canEdit && m.active} av={av} setup={setup.data!} subjects={subjects.data ?? []} onDone={done} onFail={fail} />
      <Details key={JSON.stringify([m.name, m.phone, m.email, m.person.site_id, m.enrollment.status, m.user?.id])} m={m} canEdit={canEdit} canLink={access('admin') === 'editable'}
        sites={setup.data!.sites} users={linkable} gender={av.options('gender')} onDone={() => done(t('stf.updated'))} onFail={fail} />
      <AuditInfo row={m.person} />
    </div>
  )
}

type SetupData = NonNullable<ReturnType<typeof useSetup>['data']>

function Assignments({ m, canEdit, av, setup, subjects, onDone, onFail }: { m: StaffMember; canEdit: boolean; av: ReturnType<typeof useAllowedValues>; setup: SetupData
  subjects: { id: string; name: string }[]; onDone: (s: string) => void; onFail: (x: unknown) => void }) {
  const t = useT()
  const { appUser } = useSession()
  const [adding, setAdding] = useState(false)
  const [ending, setEnding] = useState<string | null>(null)
  const [endOn, setEndOn] = useState(todayIso())
  const blank: AssignmentForm = { assignment_role: 'teacher', site_id: m.person.site_id ?? '', cohort_id: '', subject_id: '', start_date: todayIso(), end_date: '' }
  const [f, setF] = useState<AssignmentForm>(blank)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const { bind, saved } = useUnsavedForm(adding)
  const set = (k: keyof AssignmentForm) => (v: string) => setF(x => ({ ...x, [k]: v, ...(k === 'site_id' ? { cohort_id: '' } : {}) }))
  const year = setup.currentYear
  const classes = setup.cohorts.filter(c => c.time_period_id === year?.id && (!f.site_id || c.site_id === f.site_id))
  const name = (a: Assignment) => [av.label('assignment_role', a.assignment_role),
    a.cohort_id ? setup.cohorts.find(c => c.id === a.cohort_id)?.name : setup.sites.find(s => s.id === a.site_id)?.name,
    a.subject_id ? subjects.find(s => s.id === a.subject_id)?.name : null].filter(Boolean).join(' · ')
  const clash = overlaps(m.assignments, f)
  const e = (k: string) => errors[k] ? t(errors[k]) : undefined

  async function add() {
    const r = assignmentSchema.safeParse(f)
    const errs: Record<string, string> = {}
    if (!r.success) for (const i of r.error.issues) errs[String(i.path[0])] ??= i.message
    if (!errs.start_date && r.success && clash) errs.cohort_id = 'v.alreadyAssigned'
    setErrors(errs); if (Object.keys(errs).length) return
    setBusy(true)
    try {
      await addAssignment(m.person.id, r.data!, { clientId: appUser!.client_id, programId: setup.cohorts.find(c => c.id === f.cohort_id)?.program_id ?? setup.programs[0]?.id ?? null, yearId: year?.id ?? null })
      saved(); setAdding(false); setF(blank); onDone(t('stf.assigned'))
    } catch (x) { onFail(x) } finally { setBusy(false) }
  }
  async function end(a: Assignment) {
    if (endOn < a.start_date) { onFail(new Error(t('v.endBeforeStart'))); return }
    try { await endAssignment(a, endOn); setEnding(null); onDone(t('stf.ended', { what: name(a) })) } catch (x) { onFail(x) }
  }

  const current = m.assignments.filter(a => isCurrent(a))
  const other = m.assignments.filter(a => !isCurrent(a))
  return (
    <section className="rounded-lg border border-line bg-white p-4 sm:p-5" aria-labelledby="asg-h">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 id="asg-h" className="mr-auto text-base font-semibold">{t('stf.assignments')}</h2>
        {canEdit && !adding && <Button variant="quiet" onClick={() => setAdding(true)}>{t('stf.addAssignment')}</Button>}
      </div>
      {adding && (
        <fieldset {...bind} disabled={busy} className="mb-4 grid gap-3 rounded-md border border-line bg-paper p-3 sm:grid-cols-2" aria-label={t('stf.addAssignment')}>
          <Field label={t('stf.role')} info={t('info.assignmentRole')} required error={e('assignment_role')}><Select aria-invalid={!!e('assignment_role')} value={f.assignment_role} options={av.options('assignment_role')} onChange={ev => set('assignment_role')(ev.target.value)} /></Field>
          <Field label={t('f.site')} required error={e('site_id')}><Lookup label={t('f.site')} invalid={!!e('site_id')} value={f.site_id} options={setup.sites.map(s => ({ value: s.id, label: s.name }))} onChange={set('site_id')} /></Field>
          <Field label={t('f.class')} hint={t('stf.classHint')} error={e('cohort_id')}><Lookup label={t('f.class')} invalid={!!e('cohort_id')} value={f.cohort_id} allLabel={t('stf.wholeSchool')} options={classes.map(c => ({ value: c.id, label: c.name }))} onChange={set('cohort_id')} /></Field>
          <Field label={t('f.subject')}><Lookup label={t('f.subject')} value={f.subject_id} allLabel={t('stf.allSubjects')} options={subjects.map(s => ({ value: s.id, label: s.name }))} onChange={set('subject_id')} /></Field>
          <Field label={t('stf.from')} required error={e('start_date')}><Input type="date" aria-invalid={!!e('start_date')} value={f.start_date} onChange={ev => set('start_date')(ev.target.value)} /></Field>
          <Field label={t('stf.to')} hint={t('stf.toHint')} error={e('end_date')}><Input type="date" aria-invalid={!!e('end_date')} min={f.start_date} value={f.end_date} onChange={ev => set('end_date')(ev.target.value)} /></Field>
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <Button onClick={add} disabled={busy}>{busy ? t('common.saving') : t('stf.saveAssignment')}</Button>
            <Button variant="quiet" onClick={() => { saved(); setAdding(false); setF(blank); setErrors({}) }}>{t('common.cancel')}</Button>
          </div>
        </fieldset>
      )}
      {current.length === 0 && !adding && <p className="text-[15px] text-ink-soft">{t('stf.noAssignment')}</p>}
      <ul className="divide-y divide-line">
        {current.map(a => (
          <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
            <div className="mr-auto min-w-0">
              <p className="font-medium">{name(a)}</p>
              <p className="text-[13px] text-ink-soft">{t('stf.since', { date: fmtDate(a.start_date) })}{a.end_date && <> · {t('stf.until', { date: fmtDate(a.end_date) })}</>}</p>
            </div>
            {canEdit && (ending === a.id ? (
              <div className="flex flex-wrap items-end gap-2">
                <Field label={t('stf.lastDay')}><Input type="date" min={a.start_date} value={endOn} onChange={ev => setEndOn(ev.target.value)} /></Field>
                <Button variant="danger" onClick={() => end(a)}>{t('stf.endIt')}</Button>
                <Button variant="quiet" onClick={() => setEnding(null)}>{t('common.cancel')}</Button>
              </div>
            ) : <Button variant="link" onClick={() => { setEnding(a.id); setEndOn(todayIso()) }}>{t('stf.endAssignment')}</Button>)}
          </li>
        ))}
      </ul>
      {other.length > 0 && (
        <details className="mt-2">
          <summary className="min-h-9 cursor-pointer py-2 text-[14px] text-forest">{t('stf.past', { n: other.length })}</summary>
          <ul className="divide-y divide-line text-[14px] text-ink-soft">
            {other.map(a => <li key={a.id} className="py-2">{name(a)} · {fmtDate(a.start_date)} – {a.end_date ? fmtDate(a.end_date) : '…'}</li>)}
          </ul>
        </details>
      )}
    </section>
  )
}

function Details({ m, canEdit, canLink, sites, users, gender, onDone, onFail }: { m: StaffMember; canEdit: boolean; canLink: boolean; sites: { id: string; name: string }[]
  users: StaffUser[]; gender: { value: string; label: string }[]; onDone: () => void; onFail: (x: unknown) => void }) {
  const t = useT()
  const rm = useReadMode(false)
  const editable = canEdit && rm.editing
  const blank = () => ({ full_name: m.name, phone: m.phone ?? '', email: m.email ?? '', gender: m.person.gender ?? '',
    site_id: m.person.site_id ?? '', joined_on: m.enrollment.enrolled_on ?? '', user_id: m.user?.id ?? '', status: m.enrollment.status, left_on: m.enrollment.exited_on ?? todayIso() })
  const [f, setF] = useState<StaffForm & { status: string; left_on: string }>(blank)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const { bind, saved } = useUnsavedForm(editable)
  const set = (k: keyof typeof f) => (v: string) => setF(x => ({ ...x, [k]: v }))
  const e = (k: string) => errors[k] ? t(errors[k]) : undefined
  async function save() {
    const r = staffSchema.safeParse(f)
    const errs: Record<string, string> = {}
    if (!r.success) for (const i of r.error.issues) errs[String(i.path[0])] ??= i.message
    if (f.status !== 'active' && f.left_on < f.joined_on) errs.left_on = 'v.endBeforeStart'
    setErrors(errs); if (Object.keys(errs).length) return
    setBusy(true)
    try { await updateStaff(m, f); saved(); rm.view(); onDone() } catch (x) { onFail(x) } finally { setBusy(false) }
  }
  return (
    <div {...bind} ref={rm.root} data-readmode={!editable ? '' : undefined} className="space-y-4">
      <div className="flex justify-end"><EditButton show={canEdit && !rm.editing} onEdit={rm.edit} /></div>
      <fieldset disabled={!editable || busy} className="space-y-4">
        <StaffFields f={f} set={set} e={e} sites={sites} users={users} gender={gender} canLink={canLink} />
        <Section title={t('stf.stillHere')}>
          <Field label={t('f.status')}><Select value={f.status} options={[{ value: 'active', label: t('stf.active') }, { value: 'exited', label: t('stf.left') }]} onChange={ev => set('status')(ev.target.value)} /></Field>
          {f.status !== 'active' && <Field label={t('stf.leftOn')} hint={m.current.length ? t('stf.leftHint', { n: m.current.length }) : undefined} error={e('left_on')}><Input type="date" max={todayIso()} value={f.left_on} onChange={ev => set('left_on')(ev.target.value)} /></Field>}
        </Section>
      </fieldset>
      {editable && <div className="flex gap-3"><Button onClick={save} disabled={busy}>{busy ? t('common.saving') : t('stf.saveChanges')}</Button>
        <Button variant="quiet" onClick={() => { saved(); setF(blank()); setErrors({}); rm.view() }}>{t('common.cancel')}</Button></div>}
    </div>
  )
}
