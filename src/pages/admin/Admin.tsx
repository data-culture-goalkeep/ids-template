import { useState, type ReactNode } from 'react'
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom'
import { useSession } from '../../lib/session'
import { useSetup } from '../../lib/data'
import { useT } from '../../lib/i18n'
import { useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { Notice } from '../../components/ui'
import { Lookup } from '../../components/Lookup'
import { ConfigEditor } from './ConfigEditor'
import { AccessGrid, SettingEditor } from './SettingsEditors'
import { AdminRounds } from './AdminRounds'
import { AdminLists } from './AdminLists'
import { useMoreAdmin } from './more'
import { UsersAdmin } from './UsersAdmin'
import { useModules } from '../Layout'
import { BookOpen, Footprints, HeartHandshake, Package, type LucideIcon } from 'lucide-react'

export type Section = { id: string; group: string; label: string; render: (canEdit: boolean) => ReactNode }

/** Admin: every setting the modules use, one page per table or setting, grouped by module. */
export function Admin() {
  const { section = 'access' } = useParams()
  const t = useT()
  const nav = useNavigate()
  const { access, isLoading } = useModuleAccess()
  const sections = useSections()
  const modules = useModules()
  if (isLoading) return <p>{t('common.loading')}</p>
  if (access('admin') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  const canEdit = access('admin') === 'editable'
  // The first two header tabs are single pages; the third holds each module's settings, with its own menu.
  const whole = sections.find(s => s.id === section && s.group === GENERAL)
  if (whole) return <div className="min-w-0 space-y-4">{whole.render(canEdit)}</div>
  const settings = sections.filter(s => s.group !== GENERAL)
  const current = settings.find(s => s.id === section) ?? settings[0]
  const groups = [...new Set(settings.map(s => s.group))]
  // Cases and Visits share the Case work menu entry, and Content and Stock share Resources, but keep their own settings groups.
  const joined: Record<string, LucideIcon> = { [t('mod.cases')]: HeartHandshake, [t('mod.visits')]: Footprints, [t('mod.stock')]: Package, [t('mod.content')]: BookOpen }
  const icon = (g: string) => modules.find(m => m.title === g)?.icon ?? joined[g]
  return (
    <div className="grid gap-6 lg:grid-cols-[14rem_1fr]">
      {/* Section menu: on wide screens, module names head a group of links; on phones, a lookup */}
      <nav aria-label={t('adm.sections')} className="hidden lg:block">
        {groups.map((g, i) => {
          const Icon = icon(g)
          return (
            <section key={g} aria-labelledby={`adm-g-${i}`} className={i ? 'mt-3 border-t border-line pt-3' : ''}>
              <h2 id={`adm-g-${i}`} className="flex items-center gap-2 px-2 pb-1 text-[13px] font-semibold text-ink">
                {Icon && <Icon aria-hidden className="size-4 text-forest" />}{g}
              </h2>
              <ul className="ml-[15px] border-l border-line pl-2">
                {settings.filter(s => s.group === g).map(s => (
                  <li key={s.id}>
                    <NavLink to={`/admin/${s.id}`} aria-current={s.id === current.id ? 'page' : undefined}
                      className={`flex min-h-10 items-center rounded-md px-2 text-[15px] text-forest underline-offset-2 hover:bg-white hover:underline ${s.id === current.id ? 'bg-white font-semibold shadow-[inset_3px_0_0_var(--color-forest)]' : ''}`}>{s.label}</NavLink>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </nav>
      <div className="lg:hidden">
        <Lookup label={t('adm.section')} value={current.id} options={settings.map(s => ({ value: s.id, label: s.label, hint: s.group }))} onChange={v => nav(`/admin/${v}`)} />
      </div>
      <div className="min-w-0 space-y-4">
        <p className="text-[14px] text-ink-soft">{current.group}</p>
        {current.render(canEdit)}
      </div>
    </div>
  )
}

const GENERAL = 'general'

function useSections(): Section[] {
  const t = useT()
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const setup = useSetup(client_id)
  const sites = (setup.data?.sites ?? []).map(s => ({ value: s.id, label: s.name }))
  const years = (setup.data?.years ?? []).map(y => ({ value: y.id, label: y.name }))
  const programs = (setup.data?.programs ?? []).map(p => ({ value: p.id, label: p.name }))
  const fys = useRows<{ id: string; name: string; start_date: string; end_date: string }>('time_period', { client_id, period_type: 'financial_year' }, { enabled: !!client_id })
  const tools = useRows<{ id: string; name: string }>('assessment_tool', { client_id }, { enabled: !!client_id })
  const outcomes = useRows<{ id: string; code: string; name: string }>('outcome', { client_id }, { enabled: !!client_id })
  const inds = useRows<{ id: string; code: string; name: string }>('indicator', { client_id }, { enabled: !!client_id })
  const byName = (a: any, b: any) => String(a.name).localeCompare(String(b.name))
  const more = useMoreAdmin(t, client_id)
  const G = { general: GENERAL, core: t('mod.participants'), delivery: t('mod.sessions'), education: t('mod.assessments'), case: t('mod.cases'), mel: t('mod.indicators') }

  return [
    { id: 'access', group: G.general, label: t('adm.modulesAccess'), render: e => <>
      <SettingEditor settingKey="modules.enabled" kind="checks" list="module" lock={['core']} exclude={['admin']} fallback={['core']} canEdit={e} title={t('adm.modulesOn')} intro={t('adm.modulesOnSub')} />
      <AccessGrid canEdit={e} />
    </> },
    { id: 'lists', group: G.general, label: t('adm.lists'), render: () => <AdminLists /> },
    { id: 'users', group: G.general, label: t('adm.users'), render: e => <UsersAdmin canEdit={e} /> },

    { id: 'schools', group: G.core, label: t('adm.schools'), render: e => <ConfigEditor table="site" canEdit={e} title={t('adm.schools')} intro={t('adm.schoolsSub')} addLabel={t('adm.addSchool')}
      rowTitle={r => r.name} unique="name" defaults={{ status: 'active', site_type: 'school' }} fields={[
        { key: 'name', label: t('adm.name'), type: 'text', required: true }, { key: 'site_type', label: t('adm.kind'), type: 'list', list: 'site_type', required: true },
        { key: 'udise_code', label: t('adm.udise'), type: 'text' }, { key: 'status', label: t('f.status'), type: 'list', list: 'site_status', required: true }]} /> },
    { id: 'classes', group: G.core, label: t('adm.classes'), render: e => <ConfigEditor table="cohort" canEdit={e} title={t('adm.classes')} intro={t('adm.classesSub')} addLabel={t('adm.addClass')}
      rowTitle={r => r.name} unique="name" sort={(a, b) => String(b.time_period_id).localeCompare(String(a.time_period_id)) || byName(a, b)}
      defaults={{ status: 'running', program_id: programs[0]?.value ?? null }} fields={[
        { key: 'name', label: t('adm.name'), type: 'text', required: true }, { key: 'site_id', label: t('f.site'), type: 'ref', options: sites, required: true },
        { key: 'time_period_id', label: t('adm.year'), type: 'ref', options: years, required: true }, { key: 'grade', label: t('f.grade'), type: 'text' },
        { key: 'section', label: t('adm.sectionLetter'), type: 'text' }, { key: 'status', label: t('f.status'), type: 'list', list: 'cohort_status', required: true }]} /> },
    { id: 'years', group: G.core, label: t('adm.years'), render: e => <ConfigEditor table="time_period" where={{ period_type: 'academic_year' }} canEdit={e} title={t('adm.years')} intro={t('adm.yearsSub')}
      addLabel={t('adm.addYear')} rowTitle={r => r.name} unique="name" sort={(a, b) => String(b.start_date).localeCompare(String(a.start_date))}
      transform={r => r.start_date && r.end_date && String(r.end_date) < String(r.start_date) ? { ...r, end_date: r.start_date } : r} fields={[
        { key: 'name', label: t('adm.name'), type: 'text', required: true }, { key: 'start_date', label: t('adm.starts'), type: 'date', required: true }, { key: 'end_date', label: t('adm.ends'), type: 'date', required: true }]} /> },
    { id: 'enrollment', group: G.core, label: t('adm.enrollStages'), render: e => <SettingEditor settingKey="enrollment.stages_enabled" kind="checks" list="enrollment_stage" lock={['enrolled']} fallback={['enrolled']}
      canEdit={e} title={t('adm.enrollStages')} intro={t('adm.enrollStagesSub')} /> },

    { id: 'subjects', group: G.delivery, label: t('adm.subjects'), render: e => <ConfigEditor table="subject" canEdit={e} title={t('adm.subjects')} intro={t('adm.subjectsSub')} addLabel={t('adm.addSubject')}
      rowTitle={r => r.name} unique="name" fields={[{ key: 'name', label: t('adm.name'), type: 'text', required: true }, { key: 'code', label: t('adm.shortCode'), type: 'text' }]} /> },
    { id: 'session-settings', group: G.delivery, label: t('adm.sessionLength'), render: e => <SettingEditor settingKey="sessions.default_minutes" kind="number" min={5} max={480} unit={t('adm.minutes')} fallback={45}
      canEdit={e} title={t('adm.sessionLength')} intro={t('adm.sessionLengthSub')} /> },

    { id: 'rounds', group: G.education, label: t('adm.rounds'), render: () => <AdminRounds /> },
    { id: 'tools', group: G.education, label: t('adm.tools'), render: e => <ConfigEditor table="assessment_tool" canEdit={e} title={t('adm.tools')} intro={t('adm.toolsSub')} addLabel={t('adm.addTool')}
      rowTitle={r => r.name} unique="name" defaults={{ status: 'draft', tool_type: 'assessment' }} fields={[
        { key: 'name', label: t('adm.name'), type: 'text', required: true }, { key: 'tool_type', label: t('adm.kind'), type: 'list', list: 'tool_type', required: true },
        { key: 'version', label: t('adm.version'), type: 'text' }, { key: 'status', label: t('f.status'), type: 'list', list: 'tool_status', required: true },
        { key: 'attributes.levels.developing', label: t('adm.cutDeveloping'), type: 'pct', hint: t('adm.cutHint') },
        { key: 'attributes.levels.proficient', label: t('adm.cutProficient'), type: 'pct' }]} /> },
    { id: 'questions', group: G.education, label: t('adm.questions'), render: e => <Questions tools={tools.data ?? []} canEdit={e} /> },

    { id: 'case-settings', group: G.case, label: t('adm.caseSettings'), render: e => <>
      <SettingEditor settingKey="cases.first_follow_up_days" kind="number" min={0} max={90} unit={t('adm.days')} fallback={7} canEdit={e} title={t('adm.firstFollowUp')} intro={t('adm.firstFollowUpSub')} />
      <Notice>{t('adm.caseLists')} <Link className="underline" to="/admin/lists?list=case_type">{t('adm.caseTypes')}</Link> · <Link className="underline" to="/admin/lists?list=case_resolution">{t('adm.caseResolutions')}</Link> · <Link className="underline" to="/admin/lists?list=risk_level">{t('f.risk')}</Link></Notice>
    </> },

    { id: 'outcomes', group: G.mel, label: t('adm.outcomes'), render: e => <ConfigEditor table="outcome" canEdit={e} title={t('adm.outcomes')} intro={t('adm.outcomesSub')} addLabel={t('adm.addOutcome')}
      rowTitle={r => `${r.code ?? ''} ${r.name ?? ''}`} unique="code" sort={(a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99)} defaults={{ program_id: programs[0]?.value ?? null }} fields={[
        { key: 'code', label: t('adm.codeLabel'), type: 'text', required: true }, { key: 'name', label: t('adm.name'), type: 'text', required: true },
        { key: 'sort_order', label: t('adm.order'), type: 'number', integer: true, min: 0 }, { key: 'description', label: t('adm.description'), type: 'textarea', wide: true }]} /> },
    { id: 'indicators', group: G.mel, label: t('adm.indicators'), render: e => <ConfigEditor table="indicator" canEdit={e} title={t('adm.indicators')} intro={t('adm.indicatorsSub')} addLabel={t('adm.addIndicator')}
      rowTitle={r => `${r.code ?? ''} ${r.name ?? ''}`} unique="code" sort={(a, b) => (a.attributes?.sort ?? 99) - (b.attributes?.sort ?? 99)}
      defaults={{ status: 'active', frequency: 'monthly', data_source: 'manual_entry', direction: 'higher_is_better', unit: 'count', program_id: programs[0]?.value ?? null, version: 1 }} fields={[
        { key: 'code', label: t('adm.codeLabel'), type: 'text', required: true }, { key: 'name', label: t('adm.name'), type: 'text', required: true },
        { key: 'outcome_id', label: t('adm.outcome'), type: 'ref', options: (outcomes.data ?? []).map(o => ({ value: o.id, label: `${o.code} ${o.name}` })) },
        { key: 'unit', label: t('adm.unit'), type: 'list', list: 'indicator_unit', required: true }, { key: 'direction', label: t('adm.direction'), type: 'list', list: 'direction', required: true },
        { key: 'data_source', label: t('adm.source'), type: 'list', list: 'value_source', required: true }, { key: 'status', label: t('f.status'), type: 'list', list: 'tool_status', required: true },
        { key: 'attributes.sort', label: t('adm.order'), type: 'number', integer: true, min: 0 }, { key: 'definition', label: t('adm.definition'), type: 'textarea', wide: true }]} /> },
    { id: 'targets', group: G.mel, label: t('adm.targets'), render: e => <ConfigEditor table="target" canEdit={e} title={t('adm.targets')} intro={t('adm.targetsSub')} addLabel={t('adm.addTarget')}
      rowTitle={r => `${inds.data?.find(i => i.id === r.indicator_id)?.code ?? ''} · ${r.site_id ? sites.find(s => s.value === r.site_id)?.label : t('adm.everySchool')} · ${fys.data?.find(f => f.id === r.time_period_id)?.name ?? ''}`}
      defaults={{ target_type: 'absolute', program_id: programs[0]?.value ?? null }}
      transform={r => { const fy = fys.data?.find(f => f.id === r.time_period_id); return { ...r, applies_to_all: !r.site_id, period_start: fy?.start_date ?? null, period_end: fy?.end_date ?? null } }} fields={[
        { key: 'indicator_id', label: t('ind.indicator'), type: 'ref', options: (inds.data ?? []).map(i => ({ value: i.id, label: `${i.code} ${i.name}` })), required: true },
        { key: 'time_period_id', label: t('adm.finYear'), type: 'ref', options: (fys.data ?? []).map(f => ({ value: f.id, label: f.name })), required: true },
        { key: 'site_id', label: t('f.site'), type: 'ref', options: sites, hint: t('adm.blankEvery') },
        { key: 'target_value', label: t('adm.monthlyTarget'), type: 'number', required: true, min: 0 }]} /> },
    ...more,
  ]
}

/** Questions belong to a tool, so pick the tool first. */
function Questions({ tools, canEdit }: { tools: { id: string; name: string }[]; canEdit: boolean }) {
  const t = useT()
  const [tool, setTool] = useState(tools[0]?.id ?? '')
  const current = tool || tools[0]?.id || ''
  return (
    <ConfigEditor key={current} table="assessment_question" where={{ assessment_tool_id: current }} canEdit={canEdit && !!current} title={t('adm.questions')} intro={t('adm.questionsSub')}
      addLabel={t('adm.addQuestion')} rowTitle={r => `${r.item_code ?? ''} ${r.text_en ?? ''}`} unique="item_code" sort={(a, b) => (a.attributes?.sort ?? 99) - (b.attributes?.sort ?? 99)}
      defaults={{ max_score: 4 }}
      extra={<div className="max-w-md"><Lookup label={t('adm.tool')} value={current} options={tools.map(x => ({ value: x.id, label: x.name }))} onChange={setTool} /></div>}
      fields={[
        { key: 'item_code', label: t('adm.codeLabel'), type: 'text', required: true }, { key: 'domain', label: t('adm.domain'), type: 'text', hint: t('adm.domainHint') },
        { key: 'max_score', label: t('adm.maxScore'), type: 'number', integer: true, min: 1, max: 20, required: true },
        { key: 'text_en', label: 'English', type: 'text', required: true, wide: true }, { key: 'text_hi', label: 'हिन्दी', type: 'text' },
        { key: 'text_ta', label: 'தமிழ்', type: 'text' }, { key: 'text_as', label: 'অসমীয়া', type: 'text' },
        { key: 'attributes.sort', label: t('adm.order'), type: 'number', integer: true, min: 0 }, { key: 'attributes.translation_review', label: t('adm.needsReview'), type: 'bool' }]} />
  )
}
