import { useMemo, useState } from 'react'
import { useSession } from '../../lib/session'
import { useAllowedValues, useSetup } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { saveRows, useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import type { Assessment, Round, Tool } from '../../lib/assessments'
import { Badge, Button, Field, Input, Notice, Select } from '../../components/ui'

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
  const changed = v.status !== round.status || v.window_start !== (round.window_start ?? '') || v.window_end !== (round.window_end ?? '')

  async function save() {
    setMsg(null)
    const e = !v.window_start || !v.window_end ? 'adm.windowRequired' : v.window_end < v.window_start ? 'adm.windowOrder' : null
    setErr(e); if (e) return
    setBusy(true)
    try {
      await saveRows([{ table: 'assessment_round', op: 'update', row: { id: round.id, ...v } }])
      setMsg({ kind: 'success', text: t('adm.roundSaved', { round: round.label }) })
    } catch (x: any) { setMsg({ kind: 'error', text: t('adm.saveError', { msg: x.message ?? String(x) }) }) } finally { setBusy(false) }
  }

  return (
    <div className="rounded-lg border border-line bg-white p-4">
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
