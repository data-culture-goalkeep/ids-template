import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useSession } from '../../lib/session'
import { fmtDate, useAllowedValues } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { TXN_KINDS, inr, reviewTxn, type BudgetLine, type Grant, type Org, type Txn } from '../../lib/grants'
import { Badge, Button, ButtonLink, Field, Input, Notice, SearchInput, Select } from '../../components/ui'
import { Lookup } from '../../components/Lookup'
import { FilterSummary, usePaged } from '../../components/ListTools'
import { AuditInfo } from '../../components/AuditInfo'

/** Every transaction, searchable, with review: someone other than the person who entered it approves it or sends it back. */
export function Transactions() {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const t = useT()
  const [params] = useSearchParams()
  const av = useAllowedValues(['value_status'], lang)
  const grants = useRows<Grant>('grant_award', { client_id }, { enabled: !!client_id })
  const lines = useRows<BudgetLine>('grant_budget_line', { client_id }, { enabled: !!client_id })
  const txns = useRows<Txn>('finance_transaction', { client_id }, { enabled: !!client_id, order: 'transacted_on', desc: true })
  const orgs = useRows<Org>('organisation', { client_id }, { enabled: !!client_id })
  const { access } = useModuleAccess()
  const [grant, setGrant] = useState('')
  const [kind, setKind] = useState('')
  const [status, setStatus] = useState(params.get('status') ?? '')
  const [q, setQ] = useState('')
  const [reviewing, setReviewing] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)

  const gName = (id: string | null) => grants.data?.find(g => g.id === id)?.name ?? '—'
  const lName = (id: string | null) => lines.data?.find(l => l.id === id)?.budget_head ?? ''
  const oName = (id: string | null) => orgs.data?.find(o => o.id === id)?.name ?? ''
  const needle = q.trim().toLowerCase()
  const shown = (txns.data ?? []).filter(x => (TXN_KINDS as readonly string[]).includes(x.transaction_type) && (!grant || x.grant_id === grant) && (!kind || x.transaction_type === kind) && (!status || x.status === status)
    && (!needle || [x.attributes?.description, x.attributes?.reference, lName(x.budget_line_id), oName(x.organisation_id), String(x.amount)].some(v => v?.toLowerCase().includes(needle))))
  const sign = (x: Txn) => x.transaction_type === 'expense' ? -1 : 1
  const all = (txns.data ?? []).filter(x => (TXN_KINDS as readonly string[]).includes(x.transaction_type))
  const { pageRows, pager, anchor } = usePaged(shown, 'transactions', [grant, kind, status, q])
  if (grants.isLoading || txns.isLoading || av.isLoading) return <p>{t('common.loading')}</p>
  if (access('finance') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  const canEdit = access('finance') === 'editable'


  async function review(x: Txn, s: 'verified' | 'rejected') {
    if (s === 'rejected' && !note.trim()) { setMsg({ kind: 'error', text: t('v.sendBackNote') }); return }
    try { await reviewTxn(x, s, note); setMsg({ kind: 'success', text: t(s === 'verified' ? 'grt.approved1' : 'grt.sentBack1') }); setReviewing(null); setNote('') }
    catch (e: any) { setMsg({ kind: 'error', text: t('adm.saveError', { msg: e.message ?? String(e) }) }) }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto"><h1 className="text-2xl font-bold">{t('nav.transactions')}</h1><p className="text-ink-soft">{t('grt.txnSub')}</p></div>
        {canEdit && <ButtonLink to="/grants/new">{t('nav.recordTxn')}</ButtonLink>}
      </div>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      <div className="grid gap-3 rounded-lg border border-line bg-white p-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={t('cas.search')}>
          <SearchInput placeholder={t('grt.searchPlaceholder')} value={q} onChange={e => setQ(e.target.value)} />
        </Field>
        <Field label={t('grt.grant')}><Lookup label={t('grt.grant')} value={grant} allLabel={t('grt.allGrants')} options={(grants.data ?? []).map(g => ({ value: g.id, label: g.name }))} onChange={setGrant} /></Field>
        <Field label={t('grt.kind')}><Select value={kind} placeholder={t('stk.anyKind')} options={TXN_KINDS.map(k => ({ value: k, label: t(`grt.kind.${k}`) }))} onChange={e => setKind(e.target.value)} /></Field>
        <Field label={t('f.status')}><Select value={status} placeholder={t('list.anyStatus')} options={av.options('value_status').map(o => ({ ...o, label: t(`grt.status.${o.value}`) }))} onChange={e => setStatus(e.target.value)} /></Field>
      </div>
      <FilterSummary shown={shown.length} total={all.length} onReset={() => { setGrant(''); setKind(''); setStatus(''); setQ('') }} chips={[
        ...(q.trim() ? [{ label: `${t('cas.search')}: ${q.trim()}`, onRemove: () => setQ('') }] : []),
        ...(grant ? [{ label: `${t('grt.grant')}: ${gName(grant)}`, onRemove: () => setGrant('') }] : []),
        ...(kind ? [{ label: `${t('grt.kind')}: ${t(`grt.kind.${kind}`)}`, onRemove: () => setKind('') }] : []),
        ...(status ? [{ label: `${t('f.status')}: ${t(`grt.status.${status}`)}`, onRemove: () => setStatus('') }] : []),
      ]} />
      {anchor}
      {shown.length === 0 ? <Notice>{t('grt.noTxns')}</Notice> : (
        <div className="relative overflow-x-auto rounded-lg border border-line bg-white lg:overflow-clip">
          <table className="w-full min-w-[44rem] text-left text-[15px]">
            <thead className="sticky top-[var(--app-header,0px)] z-10 border-b border-line bg-paper text-[14px] text-ink-soft">
              <tr><th scope="col" className="px-4 py-2 font-medium">{t('f.date')}</th><th scope="col" className="px-3 py-2 font-medium">{t('grt.details')}</th>
                <th scope="col" className="px-3 py-2 font-medium">{t('grt.grant')}</th><th scope="col" className="px-3 py-2 text-right font-medium">{t('grt.amount')}</th>
                <th scope="col" className="px-4 py-2 font-medium">{t('f.status')}</th></tr>
            </thead>
            <tbody>
              {pageRows.map(x => {
                const mine = x.last_updated_by === appUser?.id
                return (
                  <tr key={x.id} className="border-b border-line last:border-0 align-top">
                    <td className="whitespace-nowrap px-4 py-2 tabular-nums">{fmtDate(x.transacted_on)}</td>
                    <td className="px-3 py-2">
                      <span className="font-medium">{t(`grt.kind.${x.transaction_type}`)}</span>{x.budget_line_id && <> · {lName(x.budget_line_id)}</>}
                      {x.attributes?.description && <span className="block text-[14px]">{x.attributes.description}</span>}
                      <span className="block text-[13px] text-ink-soft">{[oName(x.organisation_id), x.attributes?.reference].filter(Boolean).join(' · ')}</span>
                      {x.attributes?.over_budget_reason && <span className="block text-[13px] text-alert">{t('grt.overNote', { why: x.attributes.over_budget_reason })}</span>}
                      {x.attributes?.review_note && <span className="block text-[13px] text-ink-soft">{t('grt.reviewNote', { note: x.attributes.review_note })}</span>}
                      {reviewing === x.id && (
                        <div className="mt-2 space-y-2 rounded-md bg-paper p-2">
                          <AuditInfo row={x} className="border-t-0 pt-0" />
                          <Input aria-label={t('grt.noteLabel')} placeholder={t('grt.notePlaceholder')} value={note} onChange={e => setNote(e.target.value)} />
                          <div className="flex flex-wrap gap-2">
                            <Button type="button" onClick={() => review(x, 'verified')}>{t('grt.approve')}</Button>
                            <Button type="button" variant="quiet" onClick={() => review(x, 'rejected')}>{t('ind.sendBack')}</Button>
                            <Button type="button" variant="quiet" onClick={() => { setReviewing(null); setNote('') }}>{t('common.cancel')}</Button>
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-[14px]">{gName(x.grant_id)}</td>
                    <td className={`whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums ${sign(x) < 0 ? '' : 'text-forest'}`}>{sign(x) < 0 ? '−' : '+'}{inr(x.amount)}</td>
                    <td className="px-4 py-2">
                      <Badge value={x.status ?? 'draft'} label={t(`grt.status.${x.status ?? 'draft'}`)} />
                      {canEdit && x.status === 'submitted' && !mine && reviewing !== x.id && <Button variant="link" className="mt-1" onClick={() => { setReviewing(x.id); setNote(''); setMsg(null) }}>{t('grt.review')}</Button>}
                      {x.status === 'submitted' && mine && <span className="mt-1 block text-[12px] text-ink-soft">{t('grt.waiting')}</span>}
                    </td>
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
