import { useMemo, useState } from 'react'
import { EditButton, useReadMode } from '../../components/ReadMode'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { CalendarClock, CheckCircle2, PhoneOff } from 'lucide-react'
import { useSession } from '../../lib/session'
import { fmtDate, useAllowedValues, useEnrollments, useSetup } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { useUnsavedChanges, useUnsavedForm } from '../../lib/unsaved'
import { todayIso, useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { closeCase, closeSchema, daysBetween, followUpSchema, isOverdue, logFollowUp, reopenCase, staffOptions, updateCase, updateFollowUp, type Case, type StaffUser, type CloseForm, type FollowUp, type FollowUpForm } from '../../lib/cases'
import { Lookup } from '../../components/Lookup'
import { Badge, Button, Field, Input, Notice, Select, Textarea } from '../../components/ui'
import { AuditInfo } from '../../components/AuditInfo'

const LISTS = ['case_status', 'case_type', 'risk_level', 'contact_status', 'case_resolution']
const issues = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) => {
  const errs: Record<string, string> = {}
  if (!r.success) for (const i of r.error!.issues) errs[String(i.path[0])] ??= i.message
  return errs
}

/** One case. `caseId` and `inPanel` are set when it opens in the side panel over the case list. */
export function CaseDetail({ caseId: given, inPanel }: { caseId?: string; inPanel?: boolean } = {}) {
  const { caseId: fromUrl = '' } = useParams()
  const caseId = given ?? fromUrl
  const [params] = useSearchParams()
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const t = useT()
  const setup = useSetup(client_id)
  const av = useAllowedValues(LISTS, lang)
  const cs = useRows<Case>('case', { id: caseId })
  const users = useRows<StaffUser>('app_user', { client_id: appUser?.client_id }, { enabled: !!appUser?.client_id })
  const fus = useRows<FollowUp>('follow_up', { case_id: caseId })
  const { access, isLoading } = useModuleAccess()
  const c = cs.data?.[0]
  const enr = useEnrollments(client_id, setup.data?.currentYear?.id)
  const who = enr.data?.find(e => e.person.id === c?.person_id)
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(params.get('saved') ? { kind: 'success', text: t('cas.opened') } : null)
  const [logging, setLogging] = useState<string | 'new' | null>(null)
  const rm = useReadMode(false)

  const timeline = useMemo(() => [...(fus.data ?? [])].sort((a, b) =>
    Number(!!a.done_on) - Number(!!b.done_on) || (b.done_on ?? '').localeCompare(a.done_on ?? '') || (a.due_on ?? '').localeCompare(b.due_on ?? '')), [fus.data])

  if (isLoading || setup.isLoading || cs.isLoading || fus.isLoading || av.isLoading) return <p>{t('common.loading')}</p>
  if (access('case') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  if (!c) return <Notice kind="error">{t('cas.notFound')}</Notice>
  const canEdit = access('case') === 'editable'
  const closed = c.status === 'closed'
  const cohort = setup.data?.cohorts.find(x => x.id === c.cohort_id)
  const site = setup.data?.sites.find(x => x.id === c.site_id)
  const today = todayIso()
  const done = (text: string) => { setMsg({ kind: 'success', text }); setLogging(null) }
  const fail = (x: any) => setMsg({ kind: 'error', text: t('cas.saveError', { msg: x.message ?? String(x) }) })

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {!inPanel && <p><Link to="/cases" className="text-forest underline-offset-2 hover:underline">{t('cas.back')}</Link></p>}
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold">{who?.person.person_pii?.full_name ?? t('common.unnamed')}</h1>
          <p className="text-ink-soft">{[who?.person.external_id, cohort?.name, site?.name].filter(Boolean).join(' · ')}</p>
          {who && <Link className="text-[14px] text-forest underline" to={`/participant/${c.person_id}`}>{t('cas.profile')}</Link>}
        </div>
        <div className="flex gap-2">
          {c.risk_level && <Badge value={`risk_${c.risk_level}`} label={t('cas.riskBadge', { level: av.label('risk_level', c.risk_level) })} />}
          <Badge value={c.status} label={av.label('case_status', c.status)} />
        </div>
      </div>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      {!canEdit && <Notice>{t('mod.readOnly')}</Notice>}

      <section className="rounded-lg border border-line bg-white p-4 sm:p-5" aria-labelledby="sum-h">
        <div className="flex flex-wrap items-start justify-between gap-3"><h2 id="sum-h" className="mb-1 text-base font-semibold">{av.label('case_type', c.case_type)}</h2><EditButton show={canEdit && !closed && !rm.editing} onEdit={rm.edit} /></div>
        <p className="mb-3 text-[14px] text-ink-soft">{t('cas.openedOn', { date: fmtDate(c.opened_on) })}{closed && <> · {t('cas.closedOn', { date: fmtDate(c.closed_on) })}</>}</p>
        <p className="whitespace-pre-line">{c.attributes?.summary ?? '—'}</p>
        {closed && <p className="mt-3 rounded-md bg-paper p-3 text-[15px]"><span className="font-medium">{av.label('case_resolution', c.resolution_type)}.</span> {c.closure_reason}</p>}
        {!canEdit || closed || !rm.editing ? (
          <dl className="mt-4 grid gap-3 border-t border-line pt-4 text-[15px] sm:grid-cols-3">
            <div><dt className="text-[13px] font-medium text-ink-soft">{t('f.risk')}</dt><dd>{c.risk_level ? av.label('risk_level', c.risk_level) : '—'}</dd></div>
            <div><dt className="text-[13px] font-medium text-ink-soft">{t('f.status')}</dt><dd>{av.label('case_status', c.status)}</dd></div>
            <div><dt className="text-[13px] font-medium text-ink-soft">{t('f.owner')}</dt><dd>{staffOptions(users.data).find(o => o.value === c.owner_user_id)?.label ?? t('cas.noOwner')}</dd></div>
          </dl>)
          : <div ref={rm.root}><RiskStatus key={`${c.status}|${c.risk_level}|${c.owner_user_id}`} c={c} av={av} staff={staffOptions(users.data)} onDone={() => { rm.view(); done(t('cas.updated')) }} onCancel={rm.view} onFail={fail} /></div>}
      </section>

      <section className="rounded-lg border border-line bg-white p-4 sm:p-5" aria-labelledby="fu-h">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h2 id="fu-h" className="mr-auto text-base font-semibold">{t('cas.followUps')}</h2>
          {canEdit && !closed && logging === null && <Button type="button" variant="quiet" onClick={() => setLogging('new')}>{t('cas.logFollowUp')}</Button>}
        </div>
        {logging === 'new' && <FollowUpEditor c={c} plannedId={null} av={av} onDone={() => done(t('cas.followUpSaved'))} onCancel={() => setLogging(null)} onFail={fail} />}
        {timeline.length === 0 ? <p className="text-ink-soft">{t('cas.noFollowUps')}</p> : (
          <ol className="relative space-y-4 border-l-2 border-line pl-5">
            {timeline.map(f => {
              const overdue = !closed && isOverdue(f, today)
              const Icon = f.done_on ? (f.contact_status === 'reached' ? CheckCircle2 : PhoneOff) : CalendarClock
              return (
                <li key={f.id} className="relative">
                  <Icon aria-hidden className={`absolute -left-[31px] top-0.5 size-5 rounded-full bg-white ${f.done_on ? 'text-forest' : overdue ? 'text-alert' : 'text-ink-soft'}`} />
                  {f.done_on && logging === f.id ? (
                    <FollowUpEditor c={c} plannedId={null} past={f} av={av} onDone={() => done(t('cas.followUpUpdated'))} onCancel={() => setLogging(null)} onFail={fail} />
                  ) : f.done_on ? <>
                    <div className="flex flex-wrap items-center gap-x-3">
                      <p className="text-[14px] text-ink-soft">{fmtDate(f.done_on)} · {av.label('contact_status', f.contact_status)}</p>
                      {canEdit && !closed && <Button variant="link" aria-label={t('cas.editFollowUp', { date: fmtDate(f.done_on) })} onClick={() => setLogging(f.id)}>{t('read.edit')}</Button>}
                    </div>
                    <p className="whitespace-pre-line">{f.outcome}</p>
                  </> : <>
                    <p className={`text-[15px] ${overdue ? 'font-medium text-alert' : ''}`}>
                      {closed ? t('cas.notNeeded', { date: fmtDate(f.due_on) }) : overdue ? t('cas.dueOverdue', { date: fmtDate(f.due_on), n: daysBetween(f.due_on!, today) }) : t('cas.dueOn', { date: fmtDate(f.due_on) })}
                    </p>
                    {canEdit && !closed && logging !== f.id && <Button variant="link" onClick={() => setLogging(f.id)}>{t('cas.logThis')}</Button>}
                    {logging === f.id && <div className="mt-2"><FollowUpEditor c={c} plannedId={f.id} av={av} onDone={() => done(t('cas.followUpSaved'))} onCancel={() => setLogging(null)} onFail={fail} /></div>}
                  </>}
                </li>
              )
            })}
          </ol>
        )}
      </section>

      {canEdit && (closed
        ? <div><Button type="button" variant="quiet" onClick={() => reopenCase(c).then(() => done(t('cas.reopened')), fail)}>{t('cas.reopen')}</Button></div>
        : <CloseEditor c={c} av={av} onDone={() => done(t('cas.closedMsg'))} onFail={fail} />)}
      <AuditInfo row={c} />
    </div>
  )
}

function RiskStatus({ c, av, staff, onDone, onCancel, onFail }: { c: Case; av: ReturnType<typeof useAllowedValues>; staff: { value: string; label: string }[]; onDone: () => void; onCancel: () => void; onFail: (x: unknown) => void }) {
  const t = useT()
  const [v, setV] = useState({ risk_level: c.risk_level ?? '', status: c.status, owner_user_id: c.owner_user_id ?? '' })
  const changed = v.risk_level !== (c.risk_level ?? '') || v.status !== c.status || v.owner_user_id !== (c.owner_user_id ?? '')
  const { allow } = useUnsavedChanges(changed)
  return (
    <div className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto_auto] sm:items-end">
      <Field label={t('f.risk')} info={t('info.risk')}><Select value={v.risk_level} options={av.options('risk_level')} onChange={e => setV({ ...v, risk_level: e.target.value })} /></Field>
      {/* Closing has its own form below, with a reason. */}
      <Field label={t('f.status')}><Select value={v.status} options={av.options('case_status').filter(o => o.value !== 'closed')} onChange={e => setV({ ...v, status: e.target.value })} /></Field>
      <Field label={t('f.owner')} info={t('info.owner')}><Lookup label={t('f.owner')} value={v.owner_user_id} options={staff} onChange={o => setV({ ...v, owner_user_id: o })} /></Field>
      <Button type="button" disabled={!changed} onClick={() => updateCase(c, { risk_level: v.risk_level, status: v.status, ...(v.owner_user_id ? { owner_user_id: v.owner_user_id } : {}) }).then(() => { allow(); onDone() }, onFail)}>{t('cas.update')}</Button>
      <Button type="button" variant="quiet" onClick={() => { allow(); onCancel() }}>{t('common.cancel')}</Button>
    </div>
  )
}

/** Logs a follow-up, or corrects one already logged (`past`). */
function FollowUpEditor({ c, plannedId, past, av, onDone, onCancel, onFail }: { c: Case; plannedId: string | null; past?: FollowUp; av: ReturnType<typeof useAllowedValues>; onDone: () => void; onCancel: () => void; onFail: (x: unknown) => void }) {
  const t = useT()
  const [f, setF] = useState<FollowUpForm>({ done_on: past?.done_on ?? todayIso(), contact_status: past?.contact_status ?? '', outcome: past?.outcome ?? '', next_due: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const { bind, saved } = useUnsavedForm()
  const set = (k: keyof FollowUpForm) => (v: string) => setF(x => ({ ...x, [k]: v }))
  const e = (k: string) => errors[k] ? t(errors[k]) : undefined
  async function save() {
    const r = followUpSchema.safeParse(f)
    const errs = issues(r)
    if (!errs.done_on && c.opened_on && f.done_on < c.opened_on) errs.done_on = 'v.beforeOpened'
    setErrors(errs); if (Object.keys(errs).length) return
    setBusy(true)
    try { await (past ? updateFollowUp(past.id, r.data!) : logFollowUp(c, r.data!, plannedId)); saved(); onDone() } catch (x) { onFail(x) } finally { setBusy(false) }
  }
  return (
    <fieldset {...bind} disabled={busy} className="mb-4 grid gap-3 rounded-md border border-line bg-paper p-3 sm:grid-cols-2" aria-label={past ? t('cas.editFollowUp', { date: fmtDate(past.done_on) }) : t('cas.logFollowUp')}>
      <Field label={t('f.doneOn')} required error={e('done_on')}><Input type="date" aria-invalid={!!e('done_on')} max={todayIso()} value={f.done_on} onChange={ev => set('done_on')(ev.target.value)} /></Field>
      <Field label={t('f.contact')} info={t('info.contact')} required error={e('contact_status')}>
        <Select aria-invalid={!!e('contact_status')} value={f.contact_status} placeholder={t('common.choose')} options={av.options('contact_status')} onChange={ev => set('contact_status')(ev.target.value)} />
      </Field>
      <div className="sm:col-span-2"><Field label={t('f.whatHappened')} required error={e('outcome')}><Textarea aria-invalid={!!e('outcome')} value={f.outcome} onChange={ev => set('outcome')(ev.target.value)} /></Field></div>
      {!past && <Field label={t('f.nextDue')} hint={t('cas.nextDueHint')} error={e('next_due')}><Input type="date" aria-invalid={!!e('next_due')} min={f.done_on} value={f.next_due} onChange={ev => set('next_due')(ev.target.value)} /></Field>}
      <div className="flex items-end gap-3">
        <Button type="button" onClick={save}>{busy ? t('common.saving') : t(past ? 'stf.saveChanges' : 'cas.saveFollowUp')}</Button>
        <Button type="button" variant="quiet" onClick={onCancel}>{t('common.cancel')}</Button>
      </div>
      {past && <AuditInfo row={past} className="sm:col-span-2" />}
    </fieldset>
  )
}

function CloseEditor({ c, av, onDone, onFail }: { c: Case; av: ReturnType<typeof useAllowedValues>; onDone: () => void; onFail: (x: unknown) => void }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [f, setF] = useState<CloseForm>({ resolution_type: '', closure_reason: '', closed_on: todayIso() })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const e = (k: string) => errors[k] ? t(errors[k]) : undefined
  if (!open) return <div><Button type="button" variant="quiet" onClick={() => setOpen(true)}>{t('cas.close')}</Button></div>
  async function save() {
    const r = closeSchema.safeParse(f)
    const errs = issues(r)
    if (!errs.closed_on && c.opened_on && f.closed_on < c.opened_on) errs.closed_on = 'v.beforeOpened'
    setErrors(errs); if (Object.keys(errs).length) return
    try { await closeCase(c, r.data!); onDone() } catch (x) { onFail(x) }
  }
  return (
    <section className="rounded-lg border border-line bg-white p-4 sm:p-5" aria-labelledby="close-h">
      <h2 id="close-h" className="mb-3 text-base font-semibold">{t('cas.close')}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('f.resolution')} required error={e('resolution_type')}>
          <Select aria-invalid={!!e('resolution_type')} value={f.resolution_type} placeholder={t('common.choose')} options={av.options('case_resolution')} onChange={ev => setF({ ...f, resolution_type: ev.target.value })} />
        </Field>
        <Field label={t('f.closedOn')} required error={e('closed_on')}><Input type="date" aria-invalid={!!e('closed_on')} max={todayIso()} value={f.closed_on} onChange={ev => setF({ ...f, closed_on: ev.target.value })} /></Field>
        <div className="sm:col-span-2"><Field label={t('f.closureReason')} required error={e('closure_reason')}><Textarea aria-invalid={!!e('closure_reason')} value={f.closure_reason} onChange={ev => setF({ ...f, closure_reason: ev.target.value })} /></Field></div>
      </div>
      <div className="mt-3 flex gap-3">
        <Button type="button" onClick={save}>{t('cas.closeConfirm')}</Button>
        <Button type="button" variant="quiet" onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
      </div>
    </section>
  )
}
