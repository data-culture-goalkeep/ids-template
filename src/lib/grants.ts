import { saveRows, todayIso, uuid } from './store'
import { OFFLINE } from './powersync'
import { track } from './analytics'

export type Grant = { id: string; name: string; funder_id: string | null; start_date: string | null; end_date: string | null; approved_amount: number | null; currency: string | null }
export type BudgetLine = { id: string; grant_id: string; budget_head: string; amount: number | null }
export type Org = { id: string; name: string; org_type: string | null; roles: string[] | string | null; status: string | null }
export type Txn = { id: string; transaction_type: string; document_type: string | null; grant_id: string | null; budget_line_id: string | null; organisation_id: string | null
  amount: number | null; currency: string | null; transacted_on: string | null; status: string | null; financial_year: string | null
  attributes: { reference?: string; description?: string; over_budget_reason?: string; review_note?: string } | null; last_updated_by: string | null; created_by: string | null }

/** Kinds of transaction this module records against a grant; others in the list belong to other programs. */
export const TXN_KINDS = ['receipt', 'expense', 'refund'] as const
const counts = (t: Txn) => t.status !== 'rejected'
/** Money in from the funder (instalments), and money out net of refunds, per grant and per budget line. */
export function totals(txns: Txn[]) {
  const received = new Map<string, number>(), spent = new Map<string, number>(), lineSpent = new Map<string, number>()
  const add = (m: Map<string, number>, k: string | null, v: number) => { if (k) m.set(k, (m.get(k) ?? 0) + v) }
  for (const t of txns.filter(counts)) {
    const a = t.amount ?? 0
    if (t.transaction_type === 'receipt') add(received, t.grant_id, a)
    if (t.transaction_type === 'expense') { add(spent, t.grant_id, a); add(lineSpent, t.budget_line_id, a) }
    if (t.transaction_type === 'refund') { add(spent, t.grant_id, -a); add(lineSpent, t.budget_line_id, -a) }
  }
  return { received: (g: string) => received.get(g) ?? 0, spent: (g: string) => spent.get(g) ?? 0, lineSpent: (l: string) => lineSpent.get(l) ?? 0 }
}

/** Indian financial year (April to March) for a date, as "2026-27". */
export function financialYear(iso: string) {
  const [y, m] = iso.split('-').map(Number)
  const start = m >= 4 ? y : y - 1
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`
}
/** Share of the grant period that has passed, 0–1. */
export function elapsed(g: Grant, today = todayIso()) {
  if (!g.start_date || !g.end_date) return null
  const s = Date.parse(g.start_date), e = Date.parse(g.end_date), n = Date.parse(today)
  return Math.min(1, Math.max(0, (n - s) / (e - s)))
}
export const inr = (n: number | null | undefined) => n == null ? '—' : `₹${Math.round(n).toLocaleString('en-IN')}`

export type TxnForm = { kind: string; grant_id: string; budget_line_id: string; organisation_id: string; amount: string; transacted_on: string
  document_type: string; reference: string; description: string; over_budget_reason: string }

/** Entry rules (messages are i18n keys). Spending past a budget line is allowed only with a reason. */
export function txnProblems(f: TxnForm, grant: Grant | undefined, lineRemaining: number | null) {
  const e: Record<string, string> = {}
  if (!f.kind) e.kind = 'v.txnKind'
  if (!f.grant_id) e.grant_id = 'v.grant'
  if (f.kind !== 'receipt' && !f.budget_line_id) e.budget_line_id = 'v.budgetLine'
  const a = Number(f.amount)
  if (f.amount.trim() === '' || !Number.isFinite(a)) e.amount = 'v.number'
  else if (a <= 0) e.amount = 'v.positive'
  else if (Math.round(a * 100) !== a * 100) e.amount = 'v.paise'
  if (!f.transacted_on) e.transacted_on = 'v.date'
  else if (f.transacted_on > todayIso()) e.transacted_on = 'v.notFuture'
  else if (grant && ((grant.start_date && f.transacted_on < grant.start_date) || (grant.end_date && f.transacted_on > grant.end_date))) e.transacted_on = 'v.outsideGrant'
  if (f.kind === 'expense' && !f.description.trim()) e.description = 'v.description'
  if (f.kind === 'expense' && lineRemaining != null && !e.amount && a > lineRemaining && !f.over_budget_reason.trim()) e.over_budget_reason = 'v.overBudget'
  return e
}

/** Saves a transaction as submitted: someone other than the person who entered it then approves it or sends it back. */
export async function saveTxn(f: TxnForm, clientId: string, overBudget: boolean) {
  const row = { id: uuid(), client_id: clientId, transaction_type: f.kind, document_type: f.document_type || null, grant_id: f.grant_id,
    budget_line_id: f.kind === 'receipt' ? null : f.budget_line_id, organisation_id: f.organisation_id || null, amount: Number(f.amount), currency: 'INR',
    transacted_on: f.transacted_on, status: 'submitted', financial_year: financialYear(f.transacted_on),
    attributes: { reference: f.reference.trim() || undefined, description: f.description.trim() || undefined, over_budget_reason: overBudget ? f.over_budget_reason.trim() : undefined } }
  await saveRows([{ table: 'finance_transaction', op: 'insert', row }])
  track('transaction_saved', { kind: f.kind, over_budget: overBudget, online: navigator.onLine, offline_mode: OFFLINE })
}

export async function reviewTxn(t: Txn, status: 'verified' | 'rejected', note: string) {
  await saveRows([{ table: 'finance_transaction', op: 'update', row: { id: t.id, status, attributes: { ...(t.attributes ?? {}), review_note: note.trim() || undefined } } }])
  track('transaction_reviewed', { status, online: navigator.onLine, offline_mode: OFFLINE })
}
