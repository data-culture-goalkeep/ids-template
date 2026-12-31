import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSession } from '../../lib/session'
import { useAllowedValues } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { useUnsavedForm } from '../../lib/unsaved'
import { todayIso, useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { TXN_KINDS, inr, saveTxn, totals, txnProblems, type BudgetLine, type Grant, type Org, type Txn, type TxnForm } from '../../lib/grants'
import { Button, ButtonLink, Field, Input, Notice, Section, Select, Textarea } from '../../components/ui'
import { Lookup } from '../../components/Lookup'

export function RecordTxn() {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const t = useT()
  const av = useAllowedValues(['transaction_type', 'document_type_fin'], lang)
  const grants = useRows<Grant>('grant_award', { client_id }, { enabled: !!client_id })
  const lines = useRows<BudgetLine>('grant_budget_line', { client_id }, { enabled: !!client_id })
  const txns = useRows<Txn>('finance_transaction', { client_id }, { enabled: !!client_id })
  const orgs = useRows<Org>('organisation', { client_id }, { enabled: !!client_id })
  const { access, isLoading } = useModuleAccess()
  const blank: TxnForm = { kind: 'expense', grant_id: '', budget_line_id: '', organisation_id: '', amount: '', transacted_on: todayIso(), document_type: 'invoice', reference: '', description: '', over_budget_reason: '' }
  const [f, setF] = useState<TxnForm>(blank)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const { bind, guard, saved } = useUnsavedForm()
  const sum = useMemo(() => totals(txns.data ?? []), [txns.data])
  const set = (k: keyof TxnForm) => (v: string) => { setF(x => ({ ...x, [k]: v, ...(k === 'grant_id' ? { budget_line_id: '' } : {}) })); setErrors(({ [k]: _, ...rest }) => rest) }

  if (isLoading || grants.isLoading || lines.isLoading || txns.isLoading || av.isLoading) return <p>{t('common.loading')}</p>
  if (access('finance') !== 'editable') return <Notice kind="error">{access('finance') === 'hidden' ? t('mod.noAccess') : t('mod.readOnly')}</Notice>
  const grant = grants.data?.find(g => g.id === f.grant_id)
  const line = lines.data?.find(l => l.id === f.budget_line_id)
  const remaining = line ? (line.amount ?? 0) - sum.lineSpent(line.id) : null
  const over = f.kind === 'expense' && remaining != null && Number(f.amount) > remaining
  const e = (k: string) => errors[k] ? t(errors[k], { from: grant?.start_date ?? '', to: grant?.end_date ?? '', left: inr(remaining) }) : undefined

  async function save() {
    setMsg(null)
    const errs = txnProblems(f, grant, remaining)
    setErrors(errs); if (Object.keys(errs).length) { document.querySelector<HTMLElement>('[aria-invalid=true]')?.focus(); return }
    setBusy(true)
    try {
      await saveTxn(f, client_id!, over)
      saved()
      setMsg({ kind: 'success', text: t('grt.saved', { amount: inr(Number(f.amount)) }) })
      setF({ ...blank, kind: f.kind, grant_id: f.grant_id, transacted_on: f.transacted_on })
    } catch (x: any) { setMsg({ kind: 'error', text: t('adm.saveError', { msg: x.message ?? String(x) }) }) } finally { setBusy(false) }
  }

  return (
    <div {...bind} className="mx-auto max-w-3xl space-y-4">
      {guard}
      <p><Link to="/grants" className="text-forest underline-offset-2 hover:underline">{t('grt.back')}</Link></p>
      <div><h1 className="text-2xl font-bold">{t('nav.recordTxn')}</h1><p className="text-ink-soft">{t('grt.recordSub')}</p></div>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      <fieldset disabled={busy} className="space-y-4">
        <Section title={t('grt.what')}>
          <Field label={t('grt.kind')} required error={e('kind')}>
            <Select aria-invalid={!!e('kind')} value={f.kind} options={av.options('transaction_type').filter(o => (TXN_KINDS as readonly string[]).includes(o.value)).map(o => ({ ...o, label: t(`grt.kind.${o.value}`) }))} onChange={ev => set('kind')(ev.target.value)} />
          </Field>
          <Field label={t('f.date')} required error={e('transacted_on')}><Input type="date" aria-invalid={!!e('transacted_on')} max={todayIso()} value={f.transacted_on} onChange={ev => set('transacted_on')(ev.target.value)} /></Field>
          <Field label={t('grt.grant')} required error={e('grant_id')}>
            <Lookup label={t('grt.grant')} invalid={!!e('grant_id')} value={f.grant_id} options={(grants.data ?? []).map(g => ({ value: g.id, label: g.name }))} onChange={set('grant_id')} />
          </Field>
          {f.kind !== 'receipt' && (
            <Field label={t('grt.line')} info={t('info.budgetLine')} required error={e('budget_line_id')} hint={remaining != null ? t('grt.leftOnLine', { left: inr(remaining), budget: inr(line?.amount) }) : undefined}>
              <Lookup label={t('grt.line')} invalid={!!e('budget_line_id')} disabled={!f.grant_id} value={f.budget_line_id}
                options={(lines.data ?? []).filter(l => l.grant_id === f.grant_id).map(l => ({ value: l.id, label: l.budget_head, hint: t('grt.leftShort', { left: inr((l.amount ?? 0) - sum.lineSpent(l.id)) }) }))} onChange={set('budget_line_id')} />
            </Field>
          )}
          <Field label={t('grt.amount')} required amount={f.amount} error={e('amount')}><Input inputMode="decimal" aria-invalid={!!e('amount')} className="tabular-nums" value={f.amount} onChange={ev => set('amount')(ev.target.value.replace(/[₹,\s]/g, ''))} /></Field>
          {f.kind !== 'receipt' && (
            <Field label={t('grt.paidTo')}>
              <Lookup label={t('grt.paidTo')} value={f.organisation_id} allLabel={t('grt.noVendor')} options={(orgs.data ?? []).filter(o => o.status !== 'closed').map(o => ({ value: o.id, label: o.name }))} onChange={set('organisation_id')} />
            </Field>
          )}
        </Section>
        <Section title={t('grt.proof')}>
          <Field label={t('grt.docType')} info={t('info.docType')}><Select value={f.document_type} options={av.options('document_type_fin')} onChange={ev => set('document_type')(ev.target.value)} /></Field>
          <Field label={t('grt.reference')} hint={t('grt.referenceHint')}><Input value={f.reference} onChange={ev => set('reference')(ev.target.value)} /></Field>
          <div className="sm:col-span-2"><Field label={t('grt.description')} required={f.kind === 'expense'} error={e('description')}><Textarea aria-invalid={!!e('description')} value={f.description} onChange={ev => set('description')(ev.target.value)} /></Field></div>
          {over && (
            <div className="sm:col-span-2">
              <Notice kind="error">{t('grt.overWarning', { left: inr(remaining) })}</Notice>
              <div className="mt-3"><Field label={t('grt.overReason')} info={t('info.overBudget')} required error={e('over_budget_reason')}><Textarea aria-invalid={!!e('over_budget_reason')} value={f.over_budget_reason} onChange={ev => set('over_budget_reason')(ev.target.value)} /></Field></div>
            </div>
          )}
        </Section>
      </fieldset>
      <div className="sticky bottom-0 -mx-4 flex gap-3 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur">
        <Button type="button" disabled={busy} onClick={save}>{busy ? t('common.saving') : t('grt.submit')}</Button>
        <ButtonLink to="/grants" variant="quiet">{t('common.cancel')}</ButtonLink>
      </div>
    </div>
  )
}
