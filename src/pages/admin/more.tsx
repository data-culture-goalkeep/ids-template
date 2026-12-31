import type { Section } from './Admin'
import { ConfigEditor } from './ConfigEditor'
import { OrgList } from '../shared/OrgList'
import { SettingEditor } from './SettingsEditors'
import { useRows } from '../../lib/store'

type T = (k: string, v?: Record<string, string | number>) => string

/** Admin sections for Stock & distribution and Grants & spending. */
export function useMoreAdmin(t: T, clientId: string | undefined): Section[] {
  const orgs = useRows<{ id: string; name: string }>('organisation', { client_id: clientId }, { enabled: !!clientId })
  const grants = useRows<{ id: string; name: string }>('grant_award', { client_id: clientId }, { enabled: !!clientId })
  const orgOpts = (orgs.data ?? []).map(o => ({ value: o.id, label: o.name }))
  const grantOpts = (grants.data ?? []).map(g => ({ value: g.id, label: g.name }))
  const byName = (a: any, b: any) => String(a.name).localeCompare(String(b.name))
  const G = { stock: t('mod.stock'), finance: t('mod.grants'), jobs: t('mod.jobs'), visits: t('mod.visits'), feedback: t('mod.feedback') }
  return [
    { id: 'items', group: G.stock, label: t('adm.items'), render: e => <ConfigEditor table="inventory_item" canEdit={e} title={t('adm.items')} intro={t('adm.itemsSub')} addLabel={t('adm.addItem')}
      rowTitle={r => `${r.name ?? ''}${r.attributes?.retired ? ` (${t('adm.retired')})` : ''}`} unique="name" sort={byName} defaults={{ item_type: 'stock', unit: 'pieces' }} fields={[
        { key: 'name', label: t('adm.name'), type: 'text', required: true }, { key: 'category', label: t('adm.category'), type: 'text' },
        { key: 'item_type', label: t('adm.kind'), type: 'list', list: 'item_type', required: true }, { key: 'unit', label: t('adm.countedIn'), type: 'text', required: true, hint: t('adm.countedInHint') },
        { key: 'unit_price', label: t('adm.unitPrice'), type: 'number', min: 0, currency: true }, { key: 'attributes.reorder_level', label: t('adm.reorderLevel'), type: 'number', integer: true, min: 0, hint: t('adm.reorderHint') },
        { key: 'attributes.retired', label: t('adm.retireItem'), type: 'bool', hint: t('adm.retireHint') }]} /> },

    { id: 'grants', group: G.finance, label: t('adm.grants'), render: e => <ConfigEditor table="grant_award" canEdit={e} title={t('adm.grants')} intro={t('adm.grantsSub')} addLabel={t('adm.addGrant')}
      rowTitle={r => r.name ?? ''} unique="name" sort={(a, b) => String(b.start_date).localeCompare(String(a.start_date))} defaults={{ currency: 'INR' }}
      transform={r => r.start_date && r.end_date && String(r.end_date) < String(r.start_date) ? { ...r, end_date: r.start_date } : r} fields={[
        { key: 'name', label: t('adm.name'), type: 'text', required: true }, { key: 'funder_id', label: t('adm.funder'), type: 'ref', options: orgOpts, required: true },
        { key: 'start_date', label: t('adm.starts'), type: 'date', required: true }, { key: 'end_date', label: t('adm.ends'), type: 'date', required: true },
        { key: 'approved_amount', label: t('adm.approvedAmount'), type: 'number', required: true, min: 0, currency: true }]} /> },
    { id: 'budget-lines', group: G.finance, label: t('adm.budgetLines'), render: e => <ConfigEditor table="grant_budget_line" canEdit={e} title={t('adm.budgetLines')} intro={t('adm.budgetLinesSub')} addLabel={t('adm.addBudgetLine')}
      rowTitle={r => `${grantOpts.find(g => g.value === r.grant_id)?.label ?? ''} · ${r.budget_head ?? ''}`}
      sort={(a, b) => String(a.grant_id).localeCompare(String(b.grant_id)) || String(a.budget_head).localeCompare(String(b.budget_head))} fields={[
        { key: 'grant_id', label: t('grt.grant'), type: 'ref', options: grantOpts, required: true, fixedOnceSaved: true }, { key: 'budget_head', label: t('adm.budgetHead'), type: 'text', required: true },
        { key: 'amount', label: t('grt.budget'), type: 'number', required: true, min: 0, currency: true }]} /> },
    { id: 'organisations', group: G.finance, label: t('adm.orgs'), render: () => <OrgList module="admin" title={t('adm.orgs')} sub={t('org.sub')} addLabel={t('adm.addOrg')} /> },

    { id: 'employers', group: G.jobs, label: t('adm.employers'), render: () => <OrgList module="admin" role="employer" title={t('adm.employers')} sub={t('org.subEmployers')} addLabel={t('adm.addEmployer')} /> },
    { id: 'retention', group: G.jobs, label: t('adm.retention'), render: e => <SettingEditor settingKey="livelihood.follow_up_months" kind="checks" list="retention_month" fallback={['1', '3', '6']}
      canEdit={e} title={t('adm.retention')} intro={t('adm.retentionSub')} /> },
    { id: 'visit-settings', group: G.visits, label: t('adm.visitGap'), render: e => <SettingEditor settingKey="visits.stale_days" kind="number" min={7} max={180} unit={t('adm.days')} fallback={30}
      canEdit={e} title={t('adm.visitGap')} intro={t('adm.visitGapSub')} /> },
    { id: 'feedback-settings', group: G.feedback, label: t('adm.feedbackWait'), render: e => <SettingEditor settingKey="feedback.overdue_days" kind="number" min={1} max={90} unit={t('adm.days')} fallback={14}
      canEdit={e} title={t('adm.feedbackWait')} intro={t('adm.feedbackWaitSub')} /> },
  ]
}
