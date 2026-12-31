import { useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useSession } from '../../lib/session'
import { fmtDate, useAllowedValues, useEnrollments, useSetup } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { todayIso, useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { useSetting } from '../../lib/settings'
import { useUnsavedForm } from '../../lib/unsaved'
import { ACTIVE_STAGES, addCandidates, moveCandidate, nextStages, payRange, type Employer, type JobFollowUp, type MoveForm, type Opening, type Placement } from '../../lib/jobs'
import { Badge, Button, ButtonLink, Field, Input, Notice, Select } from '../../components/ui'
import { Lookup } from '../../components/Lookup'
import { usePaged } from '../../components/ListTools'
import { AuditInfo } from '../../components/AuditInfo'

/** One job opening and its candidates, stage by stage. */
export function JobDetail() {
  const { jobId = '' } = useParams()
  const [params] = useSearchParams()
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const t = useT()
  const setup = useSetup(client_id)
  const av = useAllowedValues(['job_opening_status', 'employment_type', 'placement_stage'], lang)
  const jobs = useRows<Opening>('job_opening', { id: jobId })
  const orgs = useRows<Employer>('organisation', { client_id }, { enabled: !!client_id })
  const pls = useRows<Placement>('placement', { job_opening_id: jobId })
  const fus = useRows<JobFollowUp>('follow_up', { client_id, follow_up_type: 'employment' }, { enabled: !!client_id })
  const enr = useEnrollments(client_id, setup.data?.currentYear?.id)
  const months = useSetting<string[]>('livelihood.follow_up_months', ['1', '3', '6'])
  const { access, isLoading } = useModuleAccess()
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(params.get('saved') ? { kind: 'success', text: t('job.saved') } : null)
  const [stage, setStage] = useState('')
  const people = useMemo(() => new Map((enr.data ?? []).map(e => [e.person.id, e])), [enr.data])
  const list = useMemo(() => (pls.data ?? []).filter(p => !stage || p.stage === stage)
    .sort((a, b) => ACTIVE_STAGES.indexOf(b.stage as never) - ACTIVE_STAGES.indexOf(a.stage as never) || (people.get(a.person_id)?.person.person_pii?.full_name ?? '').localeCompare(people.get(b.person_id)?.person.person_pii?.full_name ?? '')), [pls.data, stage, people])
  const { pageRows, pager, anchor } = usePaged(list, 'candidates', [stage])

  if (isLoading || setup.isLoading || jobs.isLoading || pls.isLoading || av.isLoading || enr.isLoading) return <p>{t('common.loading')}</p>
  if (access('livelihood') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  const job = jobs.data?.[0]
  if (!job) return <Notice kind="error">{t('job.notFound')}</Notice>
  const canEdit = access('livelihood') === 'editable'
  const all = pls.data ?? []
  const count = (s: string) => all.filter(p => p.stage === s || (s === 'joined' && p.stage === 'left' && !!p.joined_on)).length
  const joined = all.filter(p => p.stage === 'joined').length
  const name = (pid: string) => people.get(pid)?.person.person_pii?.full_name || t('common.unnamed')
  const done = (text: string) => setMsg({ kind: 'success', text })
  const fail = (x: unknown) => setMsg({ kind: 'error', text: t('adm.saveError', { msg: (x as Error)?.message ?? String(x) }) })

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <p><Link to="/jobs" className="text-forest underline-offset-2 hover:underline">{t('job.back')}</Link></p>
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold">{job.title}</h1>
          <p className="text-ink-soft">{orgs.data?.find(o => o.id === job.employer_organisation_id)?.name ?? '—'} · {av.label('employment_type', job.employment_type)}{payRange(job) && <> · {t('job.perMonth', { pay: payRange(job)! })}</>}</p>
          <p className="text-[14px] text-ink-soft">{t('job.dates', { from: fmtDate(job.opened_on), to: job.closes_on ? fmtDate(job.closes_on) : t('job.noClose') })}</p>
        </div>
        <Badge value={job.status ?? 'open'} label={av.label('job_opening_status', job.status)} />
        {canEdit && <ButtonLink to={`/jobs/${job.id}/edit`} variant="quiet">{t('job.edit')}</ButtonLink>}
      </div>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      {job.status === 'open' && joined >= (job.openings_count ?? 0) && (job.openings_count ?? 0) > 0 && <Notice>{t('job.allFilled')}</Notice>}

      {/* The pipeline at a glance: how many reached each stage. Tapping a stage shows just those candidates. */}
      <nav aria-label={t('job.stages')} className="grid grid-cols-5 gap-1 rounded-lg border border-line bg-white p-1">
        {ACTIVE_STAGES.map(s => (
          <button key={s} type="button" aria-pressed={stage === s} onClick={() => setStage(stage === s ? '' : s)}
            className={`min-h-14 rounded-md px-2 py-1 text-center outline-none focus-visible:ring-[3px] focus-visible:ring-forest/30 ${stage === s ? 'bg-forest text-white' : 'hover:bg-paper'}`}>
            <span className="block text-lg font-semibold tabular-nums">{s === 'joined' ? t('job.ofPlaces', { n: count(s), of: job.openings_count ?? 0 }) : count(s)}</span>
            <span className={`block text-[13px] ${stage === s ? 'text-white/90' : 'text-ink-soft'}`}>{av.label('placement_stage', s)}</span>
          </button>
        ))}
      </nav>

      {canEdit && job.status === 'open' && <AddCandidate job={job} taken={new Set(all.filter(p => !['rejected', 'withdrawn'].includes(p.stage ?? '')).map(p => p.person_id))}
        enr={enr.data ?? []} cohorts={setup.data?.cohorts ?? []} onDone={n => done(t('job.added', { n }))} onFail={fail} />}

      <section className="rounded-lg border border-line bg-white" aria-labelledby="cand-h">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          <h2 id="cand-h" className="mr-auto text-base font-semibold">{t('job.candidates')}</h2>
          {stage && <Button variant="link" onClick={() => setStage('')}>{t('job.showAll', { n: all.length })}</Button>}
        </div>
        {anchor}
        {list.length === 0 ? <p className="px-4 py-4 text-ink-soft">{all.length ? t('job.noneAtStage') : t('job.noCandidates')}</p> : (
          <ul className="divide-y divide-line">
            {pageRows.map(p => <Candidate key={p.id + p.stage} p={p} name={name(p.person_id)} ext={people.get(p.person_id)?.person.external_id ?? null} av={av} canEdit={canEdit}
              months={months.map(Number).filter(n => n > 0)} followUps={fus.data ?? []} clientId={client_id!} onDone={s => done(t('job.moved', { name: name(p.person_id), stage: av.label('placement_stage', s) }))} onFail={fail} />)}
          </ul>
        )}
        <div className="px-4">{pager}</div>
      </section>
      <AuditInfo row={job} />
    </div>
  )
}

function AddCandidate({ job, taken, enr, cohorts, onDone, onFail }: { job: Opening; taken: Set<string>; enr: NonNullable<ReturnType<typeof useEnrollments>['data']>
  cohorts: { id: string; name: string }[]; onDone: (n: number) => void; onFail: (x: unknown) => void }) {
  const t = useT()
  const { appUser } = useSession()
  const [pid, setPid] = useState('')
  const [on, setOn] = useState(todayIso())
  const [busy, setBusy] = useState(false)
  const { bind, saved } = useUnsavedForm()
  const options = enr.filter(e => e.status === 'active' && !taken.has(e.person.id))
    .map(e => ({ value: e.person.id, label: e.person.person_pii?.full_name || t('common.unnamed'), hint: [e.person.external_id, cohorts.find(c => c.id === e.cohort_id)?.name].filter(Boolean).join(' · ') }))
    .sort((a, b) => a.label.localeCompare(b.label))
  async function add() {
    if (!pid) return
    setBusy(true)
    try { await addCandidates(job, [{ personId: pid, enrollmentId: enr.find(e => e.person.id === pid)?.id ?? null }], on, appUser!.client_id); saved(); setPid(''); onDone(1) }
    catch (x) { onFail(x) } finally { setBusy(false) }
  }
  return (
    <fieldset {...bind} disabled={busy} className="grid gap-3 rounded-lg border border-line bg-white p-4 sm:grid-cols-[1fr_11rem_auto] sm:items-end" aria-label={t('job.addCandidate')}>
      <Field label={t('job.addCandidate')} hint={t('job.addHint')}><Lookup label={t('job.addCandidate')} value={pid} options={options} onChange={setPid} /></Field>
      <Field label={t('job.appliedOn')}><Input type="date" max={todayIso()} value={on} onChange={e => setOn(e.target.value)} /></Field>
      <Button disabled={!pid || busy} onClick={add}>{t('job.add')}</Button>
    </fieldset>
  )
}

function Candidate({ p, name, ext, av, canEdit, months, followUps, clientId, onDone, onFail }: { p: Placement; name: string; ext: string | null; av: ReturnType<typeof useAllowedValues>
  canEdit: boolean; months: number[]; followUps: JobFollowUp[]; clientId: string; onDone: (stage: string) => void; onFail: (x: unknown) => void }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const next = nextStages(p.stage)
  const [f, setF] = useState<MoveForm>({ stage: next[0] ?? '', on: todayIso(), monthly_pay: '', exit_reason: '', note: '' })
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { bind, saved } = useUnsavedForm(open)
  const when = p.stage === 'joined' ? p.joined_on : p.stage === 'left' ? p.left_on : p.stage === 'offered' ? p.offered_on : p.applied_on
  const checks = followUps.filter(x => x.placement_id === p.id)
  const ending = ['rejected', 'withdrawn', 'left'].includes(f.stage)
  async function move() {
    const earliest = p.joined_on ?? p.offered_on ?? p.applied_on ?? ''
    if (!f.stage) { setErr(t('v.stage')); return }
    if (!f.on || f.on > todayIso()) { setErr(t('v.notFuture')); return }
    if (earliest && f.on < earliest) { setErr(t('v.beforeLastStage', { date: fmtDate(earliest) })); return }
    if (f.stage === 'joined' && f.monthly_pay && !/^\d+$/.test(f.monthly_pay)) { setErr(t('v.pay')); return }
    if (ending && !f.exit_reason.trim()) { setErr(t('v.jobReason')); return }
    setErr(null); setBusy(true)
    try { await moveCandidate(p, f, { clientId, months, followUps }); saved(); setOpen(false); onDone(f.stage) } catch (x) { onFail(x) } finally { setBusy(false) }
  }
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="mr-auto min-w-0">
          <p className="truncate font-medium">{name}</p>
          <p className="text-[13px] text-ink-soft">{ext ?? t('person.noId')} · {t('job.since', { date: fmtDate(when) })}{p.monthly_pay != null && <> · ₹{p.monthly_pay.toLocaleString('en-IN')}</>}
            {checks.length > 0 && <> · {t('job.checksDone', { n: checks.filter(x => x.done_on).length, of: checks.filter(x => !x.attributes?.cancelled).length })}</>}</p>
          {p.exit_reason && <p className="text-[13px] text-ink-soft">{p.exit_reason}</p>}
        </div>
        <Badge value={p.stage ?? 'applied'} label={av.label('placement_stage', p.stage)} />
        {canEdit && next.length > 0 && !open && <Button variant="quiet" onClick={() => setOpen(true)}>{t('job.move')}</Button>}
      </div>
      {open && (
        <fieldset {...bind} disabled={busy} className="mt-3 grid gap-3 rounded-md border border-line bg-paper p-3 sm:grid-cols-2" aria-label={t('job.moveFor', { name })}>
          <Field label={t('job.newStage')} info={t('info.stage')}><Select value={f.stage} options={next.map(s => ({ value: s, label: av.label('placement_stage', s) }))} onChange={e => setF({ ...f, stage: e.target.value })} /></Field>
          <Field label={t('job.onDate')}><Input type="date" max={todayIso()} value={f.on} onChange={e => setF({ ...f, on: e.target.value })} /></Field>
          {f.stage === 'joined' && <Field label={t('job.startingPay')} amount={f.monthly_pay} hint={months.length ? t('job.checksBooked', { months: months.join(', ') }) : undefined}><Input inputMode="numeric" value={f.monthly_pay} onChange={e => setF({ ...f, monthly_pay: e.target.value.replace(/\D/g, '') })} /></Field>}
          {ending && <div className="sm:col-span-2"><Field label={t('job.why')} required><Input value={f.exit_reason} onChange={e => setF({ ...f, exit_reason: e.target.value })} /></Field></div>}
          {err && <p role="alert" className="text-[14px] text-alert sm:col-span-2">{err}</p>}
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <Button onClick={move}>{busy ? t('common.saving') : t('job.saveMove')}</Button>
            <Button variant="quiet" onClick={() => { saved(); setOpen(false); setErr(null) }}>{t('common.cancel')}</Button>
          </div>
        </fieldset>
      )}
    </li>
  )
}
