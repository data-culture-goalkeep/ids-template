import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSession } from '../../lib/session'
import { fmtDate, useAllowedValues, useEnrollments, useSetup } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { todayIso, useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { useUnsavedForm } from '../../lib/unsaved'
import { isEmployer, isPending, logRetention, retentionSchema, type Employer, type JobFollowUp, type Opening, type Placement, type RetentionForm } from '../../lib/jobs'
import { Badge, Button, Field, Input, Notice, SearchInput, Segmented, Select, Textarea } from '../../components/ui'
import { Lookup } from '../../components/Lookup'
import { FilterSummary, usePaged } from '../../components/ListTools'

/** Everyone placed in a job, and the retention checks that are due: are they still working, and what do they earn? */
export function Placements() {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const t = useT()
  const setup = useSetup(client_id)
  const av = useAllowedValues(['placement_stage', 'contact_status'], lang)
  const pls = useRows<Placement>('placement', { client_id }, { enabled: !!client_id })
  const jobs = useRows<Opening>('job_opening', { client_id }, { enabled: !!client_id })
  const orgs = useRows<Employer>('organisation', { client_id }, { enabled: !!client_id })
  const fus = useRows<JobFollowUp>('follow_up', { client_id, follow_up_type: 'employment' }, { enabled: !!client_id })
  const enr = useEnrollments(client_id, setup.data?.currentYear?.id)
  const { access, isLoading } = useModuleAccess()
  const [q, setQ] = useState('')
  const [employer, setEmployer] = useState('')
  const [stage, setStage] = useState('joined')
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const today = todayIso()

  const people = useMemo(() => new Map((enr.data ?? []).map(e => [e.person.id, e])), [enr.data])
  const name = (pid: string | null) => (pid && people.get(pid)?.person.person_pii?.full_name) || t('common.unnamed')
  const empName = (id: string | null) => orgs.data?.find(o => o.id === id)?.name ?? '—'
  const jobName = (id: string | null) => jobs.data?.find(j => j.id === id)?.title ?? '—'
  const placed = (pls.data ?? []).filter(p => p.stage === 'joined' || p.stage === 'left')
  const needle = q.trim().toLowerCase()
  const shown = useMemo(() => placed.filter(p => (!stage || p.stage === stage) && (!employer || p.employer_organisation_id === employer)
    && (!needle || [name(p.person_id), empName(p.employer_organisation_id), jobName(p.job_opening_id), p.job_role].some(x => x?.toLowerCase().includes(needle))))
    .sort((a, b) => (b.joined_on ?? '').localeCompare(a.joined_on ?? '')), [placed, stage, employer, needle]) // eslint-disable-line
  const { pageRows, pager, anchor } = usePaged(shown, 'placements', [q, employer, stage])
  // Checks due in the next week, overdue first.
  const due = (fus.data ?? []).filter(x => isPending(x) && x.due_on && x.due_on <= addDays(today, 7)).sort((a, b) => (a.due_on ?? '').localeCompare(b.due_on ?? ''))
  const { pageRows: duePage, pager: duePager } = usePaged(due, 'retention-due')

  if (isLoading || setup.isLoading || pls.isLoading || fus.isLoading || av.isLoading || enr.isLoading) return <p>{t('common.loading')}</p>
  if (access('livelihood') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  const canEdit = access('livelihood') === 'editable'
  const lastCheck = (p: Placement) => (fus.data ?? []).filter(x => x.placement_id === p.id && x.done_on).sort((a, b) => (b.done_on ?? '').localeCompare(a.done_on ?? ''))[0]
  const working = placed.filter(p => p.stage === 'joined').length
  const reached3 = placed.filter(p => p.joined_on && p.joined_on <= addDays(today, -90))
  const kept3 = reached3.filter(p => p.stage === 'joined' || (p.left_on && p.joined_on && p.left_on > addDays(p.joined_on, 90))).length

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">{t('plc.title')}</h1>
        <p className="text-ink-soft">{t('plc.sub', { working, placed: placed.length })}{reached3.length > 0 && <> · {t('plc.retention', { pct: Math.round((kept3 / reached3.length) * 100), n: reached3.length })}</>}</p>
      </div>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}

      <section className="rounded-lg border border-line bg-white" aria-labelledby="due-h">
        <h2 id="due-h" className="border-b border-line px-4 py-3 text-base font-semibold">{t('plc.dueTitle', { n: due.length })}</h2>
        {due.length === 0 ? <p className="px-4 py-4 text-ink-soft">{t('plc.noneDue')}</p> : (
          <ul className="divide-y divide-line">
            {duePage.map(x => <Check key={x.id} x={x} p={(pls.data ?? []).find(p => p.id === x.placement_id)} who={name(x.person_id)} where={`${jobName((pls.data ?? []).find(p => p.id === x.placement_id)?.job_opening_id ?? null)} · ${empName(x.employer_organisation_id)}`}
              av={av} canEdit={canEdit} late={!!x.due_on && x.due_on < today} onDone={() => setMsg({ kind: 'success', text: t('plc.logged', { name: name(x.person_id) }) })}
              onFail={e => setMsg({ kind: 'error', text: t('adm.saveError', { msg: (e as Error)?.message ?? String(e) }) })} />)}
          </ul>
        )}
        <div className="px-4">{duePager}</div>
      </section>

      <div className="grid gap-3 rounded-lg border border-line bg-white p-3 sm:grid-cols-3">
        <Field label={t('cas.search')}><SearchInput placeholder={t('plc.searchPlaceholder')} value={q} onChange={e => setQ(e.target.value)} /></Field>
        <Field label={t('job.employer')}><Lookup label={t('job.employer')} value={employer} allLabel={t('job.anyEmployer')} options={(orgs.data ?? []).filter(isEmployer).map(o => ({ value: o.id, label: o.name }))} onChange={setEmployer} /></Field>
        <Field label={t('plc.stage')}><Select value={stage} placeholder={t('plc.anyPlaced')} options={['joined', 'left'].map(s => ({ value: s, label: av.label('placement_stage', s) }))} onChange={e => setStage(e.target.value)} /></Field>
      </div>
      <FilterSummary shown={shown.length} total={placed.length} onReset={() => { setQ(''); setEmployer(''); setStage('') }} chips={[
        ...(q.trim() ? [{ label: `${t('cas.search')}: ${q.trim()}`, onRemove: () => setQ('') }] : []),
        ...(employer ? [{ label: `${t('job.employer')}: ${empName(employer)}`, onRemove: () => setEmployer('') }] : []),
        ...(stage ? [{ label: `${t('plc.stage')}: ${av.label('placement_stage', stage)}`, onRemove: () => setStage('') }] : []),
      ]} />
      {anchor}
      {shown.length === 0 ? <Notice>{placed.length ? t('plc.noneMatch') : t('plc.none')}</Notice> : (
        <div className="relative overflow-x-auto rounded-lg border border-line bg-white lg:overflow-clip">
          <table className="w-full min-w-[44rem] text-left text-[15px]">
            <thead className="sticky top-[var(--app-header,0px)] z-10 border-b border-line bg-paper text-[14px] text-ink-soft">
              <tr><th scope="col" className="px-4 py-2 font-medium">{t('f.name')}</th><th scope="col" className="px-3 py-2 font-medium">{t('job.job')}</th>
                <th scope="col" className="px-3 py-2 font-medium">{t('plc.joined')}</th><th scope="col" className="px-3 py-2 text-right font-medium">{t('plc.pay')}</th>
                <th scope="col" className="px-3 py-2 font-medium">{t('plc.lastCheck')}</th><th scope="col" className="px-4 py-2 font-medium">{t('plc.stage')}</th></tr>
            </thead>
            <tbody>
              {pageRows.map(p => {
                const c = lastCheck(p)
                const pay = c?.monthly_pay ?? p.monthly_pay
                return (
                  <tr key={p.id} className="relative border-b border-line align-top last:border-0 hover:bg-paper">
                    <td className="px-4 py-3"><Link to={`/jobs/${p.job_opening_id}`} className="font-medium after:absolute after:inset-0">{name(p.person_id)}</Link>
                      <span className="block text-[13px] text-ink-soft">{people.get(p.person_id)?.person.external_id ?? t('person.noId')}</span></td>
                    <td className="px-3 py-3 text-[14px]">{jobName(p.job_opening_id)}<span className="block text-ink-soft">{empName(p.employer_organisation_id)}</span></td>
                    <td className="whitespace-nowrap px-3 py-3 text-[14px] tabular-nums">{fmtDate(p.joined_on)}{p.left_on && <span className="block text-ink-soft">{t('plc.leftOn', { date: fmtDate(p.left_on) })}</span>}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{pay != null ? `₹${pay.toLocaleString('en-IN')}` : '—'}</td>
                    <td className="px-3 py-3 text-[14px]">{c ? <>{fmtDate(c.done_on)}<span className="block text-ink-soft">{c.attributes?.still_employed === false ? t('plc.notWorking') : c.attributes?.still_employed ? t('plc.stillWorking') : av.label('contact_status', c.contact_status)}</span></> : <span className="text-ink-soft">{t('plc.noCheck')}</span>}</td>
                    <td className="px-4 py-3"><Badge value={p.stage ?? 'joined'} label={av.label('placement_stage', p.stage)} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {pager}
    </div>
  )
}

function Check({ x, p, who, where, av, canEdit, late, onDone, onFail }: { x: JobFollowUp; p: Placement | undefined; who: string; where: string; av: ReturnType<typeof useAllowedValues>
  canEdit: boolean; late: boolean; onDone: () => void; onFail: (e: unknown) => void }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [f, setF] = useState<RetentionForm>({ done_on: todayIso(), contact_status: '', still_employed: '', monthly_pay: '', outcome: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const { bind, saved } = useUnsavedForm(open)
  const set = (k: keyof RetentionForm) => (v: string) => setF(o => ({ ...o, [k]: v }))
  const e = (k: string) => errors[k] ? t(errors[k]) : undefined
  async function save() {
    const r = retentionSchema.safeParse(f)
    const errs: Record<string, string> = {}
    if (!r.success) for (const i of r.error.issues) errs[String(i.path[0])] ??= i.message
    setErrors(errs); if (Object.keys(errs).length) return
    setBusy(true)
    try { await logRetention(x, p, r.data!); saved(); setOpen(false); onDone() } catch (err) { onFail(err) } finally { setBusy(false) }
  }
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="mr-auto min-w-0">
          <p className="font-medium">{who}</p>
          <p className="text-[13px] text-ink-soft">{where} · {t('plc.monthCheck', { m: x.attributes?.months ?? '?' })}</p>
          <p className={`text-[14px] ${late ? 'font-medium text-alert' : 'text-ink-soft'}`}>{late ? t('plc.overdue', { date: fmtDate(x.due_on) }) : t('plc.dueOn', { date: fmtDate(x.due_on) })}</p>
        </div>
        {canEdit && !open && <Button variant="quiet" onClick={() => setOpen(true)}>{t('plc.logCheck')}</Button>}
      </div>
      {open && (
        <fieldset {...bind} disabled={busy} className="mt-3 grid gap-3 rounded-md border border-line bg-paper p-3 sm:grid-cols-2" aria-label={t('plc.checkFor', { name: who })}>
          <Field label={t('f.doneOn')} required error={e('done_on')}><Input type="date" max={todayIso()} aria-invalid={!!e('done_on')} value={f.done_on} onChange={ev => set('done_on')(ev.target.value)} /></Field>
          <Field label={t('f.contact')} info={t('info.contact')} required error={e('contact_status')}><Select aria-invalid={!!e('contact_status')} value={f.contact_status} placeholder={t('common.choose')} options={av.options('contact_status')} onChange={ev => set('contact_status')(ev.target.value)} /></Field>
          {f.contact_status === 'reached' && <>
            <div className="sm:col-span-2">
              <Segmented name={`still-${x.id}`} label={t('plc.stillThere')} value={f.still_employed || null} onChange={set('still_employed')}
                options={[{ value: 'yes', label: t('plc.yesWorking') }, { value: 'no', label: t('plc.noLeft') }]} tones={{ yes: 'border-[#2f7a57] bg-[#d9f0e3] text-[#14482f]', no: 'border-[#c2463b] bg-[#fbe0dd] text-[#8a1f17]' }} />
              {e('still_employed') && <p role="alert" className="mt-1 text-[13px] text-alert">{e('still_employed')}</p>}
            </div>
            {f.still_employed === 'yes' && <Field label={t('plc.payNow')} amount={f.monthly_pay} error={e('monthly_pay')}><Input inputMode="numeric" aria-invalid={!!e('monthly_pay')} value={f.monthly_pay} onChange={ev => set('monthly_pay')(ev.target.value.replace(/\D/g, ''))} /></Field>}
          </>}
          <div className="sm:col-span-2"><Field label={f.still_employed === 'no' ? t('plc.whyLeft') : t('f.whatHappened')}><Textarea value={f.outcome} onChange={ev => set('outcome')(ev.target.value)} /></Field></div>
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <Button onClick={save}>{busy ? t('common.saving') : t('plc.saveCheck')}</Button>
            <Button variant="quiet" onClick={() => { saved(); setOpen(false) }}>{t('common.cancel')}</Button>
          </div>
        </fieldset>
      )}
    </li>
  )
}

function addDays(iso: string, n: number) { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
