import { useMemo, useState } from 'react'
import { useSession } from '../../lib/session'
import { useAllowedValues, useSetup } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { useUnsavedForm } from '../../lib/unsaved'
import { saveRows, todayIso, useRows, uuid } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import type { Assessment, Round, Tool } from '../../lib/assessments'
import { Badge, Button, Field, Input, Notice, Select } from '../../components/ui'
import { Lookup } from '../../components/Lookup'

/** Admin: open, close or plan each assessment round, and set its date window. */
export function AdminRounds() {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const t = useT()
  const setup = useSetup(client_id)
  const av = useAllowedValues(['round_status', 'round_type'], lang)
  const rounds = useRows<Round>('assessment_round', { client_id }, { enabled: !!client_id, order: 'window_start' })
  const tools = useRows<Tool>('assessment_tool', { client_id }, { enabled: !!client_id })
  const asm = useRows<Assessment>('assessment', { client_id }, { enabled: !!client_id })
  const { access, isLoading } = useModuleAccess()

  const entered = useMemo(() => {
    const m = new Map<string, number>()
    for (const a of asm.data ?? []) m.set(a.assessment_round_id, (m.get(a.assessment_round_id) ?? 0) + 1)
    return m
  }, [asm.data])

  if (isLoading || setup.isLoading || rounds.isLoading || av.isLoading) return <p>{t('common.loading')}</p>
  if (access('admin') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  const years = setup.data?.years ?? []
  const byYear = years.map(y => ({ y, list: (rounds.data ?? []).filter(r => r.time_period_id === y.id) })).filter(g => g.list.length)

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{t('adm.rounds')}</h1>
        <p className="text-ink-soft">{t('adm.roundsSub')}</p>
      </div>
      {access('admin') === 'editable' && <NewRound tools={tools.data ?? []} rounds={rounds.data ?? []} years={years} av={av} cohorts={setup.data?.cohorts ?? []} programId={setup.data?.programs[0]?.id ?? null} />}
      {byYear.length === 0 && <Notice>{t('asm.noRounds')}</Notice>}
      {byYear.map(({ y, list }) => (
        <section key={y.id} className="space-y-3" aria-labelledby={`y-${y.id}`}>
          <h2 id={`y-${y.id}`} className="text-lg font-semibold">{y.name}</h2>
          {list.map(r => <RoundRow key={r.id} round={r} tool={tools.data?.find(x => x.id === r.assessment_tool_id)} entered={entered.get(r.id) ?? 0} av={av} canEdit={access('admin') === 'editable'} />)}
        </section>
      ))}
    </div>
  )
}

function RoundRow({ round, tool, entered, av, canEdit }: { round: Round; tool?: Tool; entered: number; av: ReturnType<typeof useAllowedValues>; canEdit: boolean }) {
  const t = useT()
  const [v, setV] = useState({ status: round.status, window_start: round.window_start ?? '', window_end: round.window_end ?? '' })
  const [err, setErr] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const { bind: ub, saved: usaved } = useUnsavedForm(canEdit)
  const changed = v.status !== round.status || v.window_start !== (round.window_start ?? '') || v.window_end !== (round.window_end ?? '')

  async function save() {
    setMsg(null)
    const e = !v.window_start || !v.window_end ? 'adm.windowRequired' : v.window_end < v.window_start ? 'adm.windowOrder' : null
    setErr(e); if (e) return
    setBusy(true)
    try {
      await saveRows([{ table: 'assessment_round', op: 'update', row: { id: round.id, ...v } }])
      usaved(); setMsg({ kind: 'success', text: t('adm.roundSaved', { round: round.label }) })
    } catch (x: any) { setMsg({ kind: 'error', text: t('adm.saveError', { msg: x.message ?? String(x) }) }) } finally { setBusy(false) }
  }

  return (
    <div {...ub} className="rounded-lg border border-line bg-white p-4">
      <div className="mb-3 flex flex-wrap items-start gap-x-3 gap-y-1">
        <div className="mr-auto">
          <h3 className="font-semibold">{round.label}</h3>
          <p className="text-[14px] text-ink-soft">{tool?.name} · {av.label('round_type', round.round_type)} · {t('adm.entered', { n: entered })}</p>
        </div>
        <Badge value={round.status} label={av.label('round_status', round.status)} />
      </div>
      <fieldset disabled={!canEdit || busy} className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
        <Field label={t('f.status')}>
          <Select value={v.status} options={av.options('round_status')} onChange={e => setV({ ...v, status: e.target.value })} />
        </Field>
        <Field label={t('adm.opens')} error={err ? t(err) : undefined}>
          <Input type="date" aria-invalid={!!err} value={v.window_start} onChange={e => setV({ ...v, window_start: e.target.value })} />
        </Field>
        <Field label={t('adm.closes')}>
          <Input type="date" aria-invalid={!!err} value={v.window_end} onChange={e => setV({ ...v, window_end: e.target.value })} />
        </Field>
        {canEdit && <Button type="button" onClick={save} disabled={!changed || busy}>{busy ? t('common.saving') : t('adm.saveRound')}</Button>}
      </fieldset>
      {changed && v.status === 'closed' && round.status === 'open' && <p className="mt-2 text-[14px] text-ink-soft">{t('adm.closeNote')}</p>}
      {msg && <div className="mt-3"><Notice kind={msg.kind}>{msg.text}</Notice></div>}
    </div>
  )
}

/** Adds a round: which tool, which kind of round, which year, when it is open, and optionally just one class. */
function NewRound({ tools, rounds, years, av, cohorts, programId }: {
  tools: Tool[]; rounds: Round[]; years: { id: string; name: string; start_date: string; end_date: string }[]; av: ReturnType<typeof useAllowedValues>
  cohorts: { id: string; name: string; time_period_id: string | null }[]; programId: string | null
}) {
  const { appUser } = useSession()
  const t = useT()
  const [open, setOpen] = useState(false)
  const blank = { assessment_tool_id: tools.find(x => (x as any).status !== 'retired')?.id ?? '', round_type: '', time_period_id: years.find(y => y.start_date <= todayIso() && todayIso() <= y.end_date)?.id ?? years[0]?.id ?? '', label: '', window_start: '', window_end: '', status: 'planned', cohort_id: '' }
  const [v, setV] = useState(blank)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const { bind: ub, saved: usaved } = useUnsavedForm()
  const set = (k: keyof typeof v) => (x: string) => setV(o => {
    const n = { ...o, [k]: x }
    // Suggest a label from the round type and year until someone types their own.
    const auto = (r: typeof o) => [av.label('round_type', r.round_type), years.find(y => y.id === r.time_period_id)?.name.replace(/^AY /, '')].filter(Boolean).join(' ')
    if ((k === 'round_type' || k === 'time_period_id') && (!o.label || o.label === auto(o))) n.label = auto(n)
    return n
  })
  const dup = rounds.find(r => r.assessment_tool_id === v.assessment_tool_id && r.round_type === v.round_type && r.time_period_id === v.time_period_id && (r.cohort_id ?? '') === v.cohort_id)

  async function save() {
    setMsg(null)
    const e: Record<string, string> = {}
    for (const k of ['assessment_tool_id', 'round_type', 'time_period_id', 'label', 'window_start', 'window_end'] as const) if (!v[k].trim()) e[k] = 'adm.required'
    if (!e.window_end && !e.window_start && v.window_end < v.window_start) e.window_end = 'adm.windowOrder'
    setErrors(e); if (Object.keys(e).length) return
    setBusy(true)
    try {
      await saveRows([{ table: 'assessment_round', op: 'insert', row: { id: uuid(), client_id: appUser!.client_id, ...v, label: v.label.trim(), cohort_id: v.cohort_id || null, program_id: programId, source_system: 'app' } }])
      usaved(); setMsg({ kind: 'success', text: t('adm.roundAdded', { round: v.label.trim() }) }); setV(blank); setOpen(false)
    } catch (x: any) { setMsg({ kind: 'error', text: t('adm.saveError', { msg: x.message ?? String(x) }) }) } finally { setBusy(false) }
  }
  const e = (k: string) => errors[k] ? t(errors[k]) : undefined
  if (!open) return <div className="space-y-3">{msg && <Notice kind={msg.kind}>{msg.text}</Notice>}<Button type="button" onClick={() => setOpen(true)}>{t('adm.addRound')}</Button></div>
  return (
    <section {...ub} className="rounded-lg border border-forest/40 bg-white p-4" aria-labelledby="new-round-h">
      <h2 id="new-round-h" className="mb-3 text-lg font-semibold">{t('adm.addRound')}</h2>
      <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label={t('adm.tool')} required error={e('assessment_tool_id')}>
          <Lookup label={t('adm.tool')} invalid={!!e('assessment_tool_id')} value={v.assessment_tool_id} options={tools.map(x => ({ value: x.id, label: x.name }))} onChange={set('assessment_tool_id')} />
        </Field>
        <Field label={t('adm.roundType')} info={t('info.roundType')} required error={e('round_type')}>
          <Select aria-invalid={!!e('round_type')} value={v.round_type} placeholder={t('common.choose')} options={av.options('round_type')} onChange={ev => set('round_type')(ev.target.value)} />
        </Field>
        <Field label={t('adm.year')} required error={e('time_period_id')}>
          <Lookup label={t('adm.year')} invalid={!!e('time_period_id')} value={v.time_period_id} options={years.map(y => ({ value: y.id, label: y.name }))} onChange={set('time_period_id')} />
        </Field>
        <Field label={t('adm.label')} required hint={t('adm.labelHint')} error={e('label')}>
          <Input aria-invalid={!!e('label')} value={v.label} onChange={ev => set('label')(ev.target.value)} />
        </Field>
        <Field label={t('adm.opens')} required error={e('window_start')}><Input type="date" aria-invalid={!!e('window_start')} value={v.window_start} onChange={ev => set('window_start')(ev.target.value)} /></Field>
        <Field label={t('adm.closes')} required error={e('window_end')}><Input type="date" aria-invalid={!!e('window_end')} value={v.window_end} onChange={ev => set('window_end')(ev.target.value)} /></Field>
        <Field label={t('f.status')}><Select value={v.status} options={av.options('round_status')} onChange={ev => set('status')(ev.target.value)} /></Field>
        <Field label={t('adm.onlyClass')} info={t('info.onlyClass')} hint={t('adm.onlyClassHint')}>
          <Lookup label={t('adm.onlyClass')} value={v.cohort_id} allLabel={t('adm.allClasses')} options={cohorts.filter(c => c.time_period_id === v.time_period_id).map(c => ({ value: c.id, label: c.name }))} onChange={set('cohort_id')} />
        </Field>
      </fieldset>
      {dup && <div className="mt-3"><Notice>{t('adm.dupRound', { round: dup.label })}</Notice></div>}
      {msg && <div className="mt-3"><Notice kind={msg.kind}>{msg.text}</Notice></div>}
      <div className="mt-3 flex gap-3">
        <Button type="button" disabled={busy} onClick={save}>{busy ? t('common.saving') : t('adm.saveNewRound')}</Button>
        <Button type="button" variant="quiet" onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
      </div>
    </section>
  )
}
