import { useEffect, useMemo, useState } from 'react'
import { EditButton, useReadMode } from '../../components/ReadMode'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useSession } from '../../lib/session'
import { AuditInfo } from '../../components/AuditInfo'
import { fmtDate, useAllowedValues, useEnrollments, useSetup } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { todayIso, useRows } from '../../lib/store'
import { useSetting } from '../../lib/settings'
import { useModuleAccess } from '../../lib/modules'
import { COUNTS_AS_THERE, saveSession, sessionSchema, type Attendance, type Session, type SessionForm } from '../../lib/sessions'
import { Button, ButtonLink, Field, Input, MARK_TONES, Notice, Section, Segmented, Select } from '../../components/ui'
import { Lookup } from '../../components/Lookup'
import { useUnsavedChanges } from '../../lib/unsaved'
import { usePaged } from '../../components/ListTools'

/** Unsaved attendance is kept on the device until it's saved, so a closed tab or a flat battery doesn't lose 60 marks. */
type Draft = { form: SessionForm; marks: Record<string, string>; at: string }
const draftKey = (id: string | undefined) => `ids.draft.session.${id ?? 'new'}`
const readDraft = (id: string | undefined): Draft | null => { try { return JSON.parse(localStorage.getItem(draftKey(id)) ?? 'null') } catch { return null } }
const writeDraft = (id: string | undefined, d: Draft | null) => { try { d ? localStorage.setItem(draftKey(id), JSON.stringify(d)) : localStorage.removeItem(draftKey(id)) } catch { /* storage unavailable */ } }

const LISTS = ['session_status', 'session_mode', 'attendance_status']
/** The marks shown on the roster, in list order; "partial" stays available in the data but is rare enough to leave off the phone screen. */
const ROSTER_MARKS = ['present', 'absent', 'late', 'excused']

export function SessionEdit() {
  const { sessionId } = useParams()
  const isNew = !sessionId
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const t = useT()
  const setup = useSetup(client_id)
  const year = setup.data?.currentYear
  const av = useAllowedValues(LISTS, lang)
  const ses = useRows<Session>('session', { id: sessionId ?? '' }, { enabled: !isNew })
  const att = useRows<Attendance>('attendance', { session_id: sessionId ?? '' }, { enabled: !isNew })
  const { access, isLoading: accessLoading } = useModuleAccess()
  const [resets, setResets] = useState(0)

  if (setup.isLoading || av.isLoading || ses.isLoading || att.isLoading || accessLoading) return <p>{t('common.loading')}</p>
  if (access('delivery') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  if (!year || !appUser) return <Notice kind="error">{t('enroll.noYear')}</Notice>
  const session = isNew ? null : ses.data?.[0] ?? null
  if (!isNew && !session) return <Notice kind="error">{t('ses.notFound')}</Notice>
  return <Editor key={`${session?.id ?? 'new'}-${resets}`} session={session} attendance={att.data ?? []} av={av} setup={setup.data!} canEdit={access('delivery') === 'editable'} onReset={() => setResets(n => n + 1)} />
}

type SetupData = NonNullable<ReturnType<typeof useSetup>['data']>

function Editor({ session, attendance, av, setup, canEdit: mayEdit, onReset }: { session: Session | null; attendance: Attendance[]; av: ReturnType<typeof useAllowedValues>; setup: SetupData; canEdit: boolean; onReset: () => void }) {
  // A saved session opens for reading; Edit (or a restored draft) switches to the form. `canEdit` below means "editing now".
  const rm = useReadMode(!session)
  const canEdit = mayEdit && rm.editing
  const { appUser } = useSession()
  const client_id = appUser!.client_id
  const t = useT()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const { years, cohorts, sites } = setup
  const year = setup.currentYear!
  const enr = useEnrollments(client_id, year.id)
  const subjects = useRows<{ id: string; name: string }>('subject', { client_id })
  const others = useRows<Session>('session', { client_id }, { order: 'planned_on' })
  const defaultMinutes = useSetting<number>('sessions.default_minutes', 45)

  const classes = cohorts.filter(c => c.time_period_id === year.id || c.id === session?.cohort_id)
  const classOptions = classes.map(c => ({ value: c.id, label: c.name, hint: sites.find(s => s.id === c.site_id)?.name }))
  // A draft left unsaved on this device reopens straight into editing.
  const [draft] = useState(() => mayEdit ? readDraft(session?.id) : null)
  const [restored, setRestored] = useState(!!draft)
  useEffect(() => { if (draft && !rm.editing) rm.edit() }, [])  // eslint-disable-line react-hooks/exhaustive-deps
  const [touched, setTouched] = useState(!!draft)
  const [form, setForm] = useState<SessionForm>(() => draft?.form ?? ({
    cohort_id: session?.cohort_id ?? params.get('class') ?? '', status: session?.status ?? 'held',
    date: session?.held_on ?? session?.planned_on ?? todayIso(), topic: session?.topic ?? '', subject_id: session?.subject_id ?? '',
    mode: session?.mode ?? 'in_person', duration_minutes: session?.duration_minutes != null ? String(session.duration_minutes) : session ? '' : String(defaultMinutes), cancel_reason: session?.cancel_reason ?? '',
  }))
  const set = (k: keyof SessionForm) => (v: string) => { setTouched(true); setForm(f => ({ ...f, [k]: v })) }
  // The default length (an Admin setting) may arrive after the form opens: apply it to a new session not yet edited.
  const [touchedLen, setTouchedLen] = useState(false)
  useEffect(() => { if (!session && !touchedLen && !draft) setForm(f => ({ ...f, duration_minutes: String(defaultMinutes) })) }, [defaultMinutes, session, touchedLen, draft])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Everyone active in the class who had joined by the session date, plus anyone already marked on it (say, since moved class).
  const roster = useMemo(() => {
    const marked = new Set(attendance.map(a => a.person_id))
    return (enr.data ?? [])
      .filter(e => marked.has(e.person.id) || (e.cohort_id === form.cohort_id && e.status === 'active' && (!e.enrolled_on || e.enrolled_on <= form.date)))
      .map(e => ({ id: e.person.id, name: e.person.person_pii?.full_name ?? t('common.unnamed'), ext: e.person.external_id }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [enr.data, form.cohort_id, form.date, attendance, t])

  // A new held session starts with everyone present: the quickest path is to tap only the absentees.
  const [marks, setMarksRaw] = useState<Record<string, string>>(() => draft?.marks ?? Object.fromEntries(attendance.map(a => [a.person_id, a.status ?? ''])))
  const setMarks: typeof setMarksRaw = v => { setTouched(true); setMarksRaw(v) }
  useEffect(() => {
    if (session) return
    setMarksRaw(m => Object.fromEntries(roster.map(r => [r.id, m[r.id] ?? 'present'])))
  }, [roster, session])
  // Keep the draft on the device while there are unsaved changes.
  useEffect(() => { if (touched && canEdit) writeDraft(session?.id, { form, marks, at: new Date().toISOString() }) }, [touched, form, marks, session, canEdit])
  const { guard, allow } = useUnsavedChanges(touched && canEdit)
  const discardDraft = () => { writeDraft(session?.id, null); allow(); nav(0) }

  const { pageRows: rosterPage, pager, anchor } = usePaged(roster, 'attendance', [form.cohort_id])
  const held = form.status === 'held'
  const cls = cohorts.find(c => c.id === form.cohort_id)
  const markOptions = av.options('attendance_status').filter(o => ROSTER_MARKS.includes(o.value))
  const rosterMarks = Object.fromEntries(roster.filter(r => marks[r.id]).map(r => [r.id, marks[r.id]]))
  const tally = (v: string) => Object.values(rosterMarks).filter(m => m === v).length
  const unmarked = roster.filter(r => !marks[r.id]).length
  const clash = (others.data ?? []).find(s => s.id !== session?.id && s.cohort_id === form.cohort_id && s.status !== 'cancelled' && (s.held_on ?? s.planned_on) === form.date)
  const e = (k: string) => errors[k] ? t(errors[k]) : undefined
  const readOnly = !canEdit

  async function submit(ev: React.FormEvent) {
    ev.preventDefault()
    setSaveError(null)
    const r = sessionSchema.safeParse(form)
    const errs: Record<string, string> = {}
    if (!r.success) for (const i of r.error.issues) errs[String(i.path[0])] ??= i.message
    if (held && form.cohort_id && unmarked > 0) errs.roster = 'v.unmarked'
    setErrors(errs)
    if (Object.keys(errs).length) { document.querySelector<HTMLElement>('[aria-invalid=true], [data-error]')?.focus(); return }
    setBusy(true)
    try {
      await saveSession(form, held ? rosterMarks : {}, { session, attendance }, { clientId: client_id, programId: cls?.program_id ?? null, siteId: cls?.site_id ?? null })
      writeDraft(session?.id, null); allow()
      nav(`/sessions?saved=1&class=${form.cohort_id}`)
    } catch (x: any) { setSaveError(x.message ?? String(x)) } finally { setBusy(false) }
  }

  const title = session ? t('ses.editTitle', { cls: cls?.name ?? '', date: fmtDate(form.date) }) : t('ses.newTitle')
  return (
    <form noValidate onSubmit={submit} ref={rm.root as unknown as React.RefObject<HTMLFormElement>} data-readmode={!canEdit ? '' : undefined} className="mx-auto max-w-3xl space-y-4">
      <p><Link to={`/sessions${form.cohort_id ? `?class=${form.cohort_id}` : ''}`} className="text-forest underline-offset-2 hover:underline">{t('ses.back')}</Link></p>
      <div>
        <div className="flex flex-wrap items-start justify-between gap-3"><h1 className="text-2xl font-bold">{title}</h1><EditButton show={mayEdit && !rm.editing} onEdit={rm.edit} /></div>
        <p className="text-ink-soft">{cls ? `${sites.find(s => s.id === cls.site_id)?.name ?? ''} · ${years.find(y => y.id === cls.time_period_id)?.name ?? ''}` : t('ses.pickClass')}</p>
      </div>
      {guard}
      {!mayEdit && <Notice>{t('mod.readOnly')}</Notice>}
      {restored && draft && <Notice>{t('ses.draftRestored', { when: new Date(draft.at).toLocaleString() })} <button type="button" className="ml-1 font-medium underline" onClick={() => { setRestored(false); discardDraft() }}>{t('ses.discardDraft')}</button></Notice>}

      <fieldset disabled={readOnly || busy} className="space-y-4">
        <Section title={t('ses.details')}>
          <Field label={t('f.class')} required error={e('cohort_id')}>
            <Lookup label={t('f.class')} invalid={!!e('cohort_id')} value={form.cohort_id} disabled={!!session} options={classOptions} onChange={set('cohort_id')} />
          </Field>
          <Field label={t('f.status')} required error={e('status')}>
            <Select aria-invalid={!!e('status')} value={form.status} options={av.options('session_status')} onChange={ev => set('status')(ev.target.value)} />
          </Field>
          <Field label={held ? t('f.heldOn') : t('f.plannedFor')} required error={e('date')}>
            <Input type="date" aria-invalid={!!e('date')} value={form.date} max={held ? todayIso() : undefined} onChange={ev => set('date')(ev.target.value)} />
          </Field>
          <Field label={t('f.topic')} required={held} error={e('topic')}>
            <Input aria-invalid={!!e('topic')} value={form.topic} onChange={ev => set('topic')(ev.target.value)} />
          </Field>
          <Field label={t('f.subject')}>
            <Lookup label={t('f.subject')} value={form.subject_id ?? ''} allLabel={t('f.notRecorded')} options={(subjects.data ?? []).map(s => ({ value: s.id, label: s.name }))} onChange={set('subject_id')} />
          </Field>
          <Field label={t('f.mode')} info={t('info.mode')}>
            <Select value={form.mode} placeholder={t('f.notRecorded')} options={av.options('session_mode')} onChange={ev => set('mode')(ev.target.value)} />
          </Field>
          <Field label={t('f.duration')} error={e('duration_minutes')}>
            <Input inputMode="numeric" aria-invalid={!!e('duration_minutes')} value={form.duration_minutes} onChange={ev => { setTouchedLen(true); set('duration_minutes')(ev.target.value) }} />
          </Field>
          {!held && form.status !== 'planned' && (
            <Field label={t('f.cancelReason')} required error={e('cancel_reason')}>
              <Input aria-invalid={!!e('cancel_reason')} value={form.cancel_reason} onChange={ev => set('cancel_reason')(ev.target.value)} />
            </Field>
          )}
        </Section>
        {clash && <Notice>{t('ses.clash')} <Link className="underline" to={`/sessions/${clash.id}`}>{t('ses.openIt')}</Link></Notice>}

        {held && form.cohort_id && (
          <section className="rounded-lg border border-line bg-white p-4 sm:p-5" aria-labelledby="roster-h">
            <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <h2 id="roster-h" className="mr-auto text-base font-semibold">{t('ses.attendance')}</h2>
              {!readOnly && <>
                <Button type="button" variant="quiet" onClick={() => setMarks(m => ({ ...m, ...Object.fromEntries(roster.map(r => [r.id, 'present'])) }))}>{t('ses.allPresent')}</Button>
                <Button type="button" variant="quiet" onClick={() => setMarks(m => ({ ...m, ...Object.fromEntries(roster.map(r => [r.id, 'absent'])) }))}>{t('ses.allAbsent')}</Button>
                <Button type="button" variant="link" onClick={() => setMarks(m => ({ ...m, ...Object.fromEntries(roster.map(r => [r.id, ''])) }))}>{t('ses.clearMarks')}</Button>
              </>}
            </div>
            <p className="mb-3 text-[15px] tabular-nums" aria-live="polite">
              {markOptions.map(o => `${tally(o.value)} ${o.label}`).join(' · ')}
              {unmarked > 0 && <> · <span className="text-alert">{t('ses.unmarked', { n: unmarked })}</span></>}
              {' · '}{t('ses.headcount', { n: Object.values(rosterMarks).filter(m => COUNTS_AS_THERE.has(m)).length })}
            </p>
            {e('roster') && <p role="alert" data-error tabIndex={-1} className="mb-3 text-[14px] text-alert">{t('v.unmarked', { n: unmarked })}</p>}
            {anchor}
            {roster.length === 0 ? <Notice>{t('ses.emptyClass')}</Notice> : (
              <ul className="divide-y divide-line">
                {rosterPage.map(r => (
                  <li key={r.id} className="grid gap-2 py-3 sm:grid-cols-[1fr_22rem] sm:items-center">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{r.name}</p>
                      <p className="text-[13px] text-ink-soft">{r.ext ?? t('person.noId')}</p>
                    </div>
                    <Segmented name={`m-${r.id}`} label={t('ses.markFor', { name: r.name })} options={markOptions} tones={MARK_TONES} value={marks[r.id] ?? null}
                      onChange={v => setMarks(m => ({ ...m, [r.id]: v }))} disabled={readOnly} />
                  </li>
                ))}
              </ul>
            )}
            {pager}
          </section>
        )}
      </fieldset>

      <AuditInfo row={session} />
      {saveError && <Notice kind="error">{t('ses.saveError', { msg: saveError })}</Notice>}
      {!readOnly && (
        <div className="sticky bottom-0 -mx-4 flex gap-3 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur">
          <Button type="submit" disabled={busy}>{busy ? t('common.saving') : t('ses.save')}</Button>
          {session ? <Button type="button" variant="quiet" onClick={() => { allow(); writeDraft(session.id, null); onReset() }}>{t('common.cancel')}</Button>
            : <ButtonLink to="/sessions" variant="quiet">{t('common.cancel')}</ButtonLink>}
        </div>
      )}
    </form>
  )
}
