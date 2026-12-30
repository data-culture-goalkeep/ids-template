import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useSession } from '../../lib/session'
import { fmtDate, useAllowedValues, useEnrollments, useSetup } from '../../lib/data'
import { useLang } from '../../lib/lang'
import { useT } from '../../lib/i18n'
import { todayIso, useRows } from '../../lib/store'
import { useModuleAccess } from '../../lib/modules'
import { daysBetween, isOverdue, nextDue, type Case, type FollowUp } from '../../lib/cases'
import { Badge, Button, Field, Notice, Select } from '../../components/ui'
import { Lookup } from '../../components/Lookup'

const LISTS = ['case_status', 'case_type', 'risk_level']

/** Everyone with an open concern: how serious, and when someone next needs to check in. Overdue follow-ups come first. */
export function CaseList() {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const { lang } = useLang()
  const t = useT()
  const [params] = useSearchParams()
  const setup = useSetup(client_id)
  const year = setup.data?.currentYear
  const av = useAllowedValues(LISTS, lang)
  const cases = useRows<Case>('case', { client_id }, { enabled: !!client_id, order: 'opened_on', desc: true })
  const fus = useRows<FollowUp>('follow_up', { client_id, follow_up_type: 'case' }, { enabled: !!client_id })
  const enr = useEnrollments(client_id, year?.id)
  const { access } = useModuleAccess()
  const [status, setStatus] = useState('not_closed')
  const [risk, setRisk] = useState('')
  const [cls, setCls] = useState('')
  const [overdueOnly, setOverdueOnly] = useState(false)
  const today = todayIso()

  const people = useMemo(() => new Map((enr.data ?? []).map(e => [e.person.id, e])), [enr.data])
  const byCase = useMemo(() => {
    const m = new Map<string, FollowUp[]>()
    for (const f of fus.data ?? []) if (f.case_id) (m.get(f.case_id) ?? m.set(f.case_id, []).get(f.case_id)!).push(f)
    return m
  }, [fus.data])
  const rows = useMemo(() => (cases.data ?? []).map(c => {
    const next = c.status === 'closed' ? null : nextDue(byCase.get(c.id) ?? [])
    return { c, next, overdue: !!next && isOverdue(next, today), who: people.get(c.person_id) }
  }), [cases.data, byCase, people, today])
  const shown = rows
    .filter(r => (status === 'not_closed' ? r.c.status !== 'closed' : !status || r.c.status === status) && (!risk || r.c.risk_level === risk)
      && (!cls || r.c.cohort_id === cls) && (!overdueOnly || r.overdue))
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || (a.next?.due_on ?? '9').localeCompare(b.next?.due_on ?? '9'))

  if (setup.isLoading || cases.isLoading || fus.isLoading || av.isLoading) return <p>{t('common.loading')}</p>
  if (access('case') === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  if (cases.error) return <Notice kind="error">{t('cas.loadError', { msg: cases.error.message })}</Notice>
  const open = rows.filter(r => r.c.status !== 'closed')
  const classes = (setup.data?.cohorts ?? []).filter(c => c.time_period_id === year?.id)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold">{t('cas.title')}</h1>
          <p className="text-ink-soft">
            {t('cas.summary', { open: open.length, high: open.filter(r => r.c.risk_level === 'high').length })}
            {open.some(r => r.overdue) && <> · <span className="font-medium text-alert">{t('cas.overdueCount', { n: open.filter(r => r.overdue).length })}</span></>}
          </p>
        </div>
        {access('case') === 'editable' && <Link to="/cases/new"><Button>{t('nav.openCase')}</Button></Link>}
      </div>
      {params.get('saved') && <Notice kind="success">{t('cas.saved')}</Notice>}

      <div className="grid gap-3 rounded-lg border border-line bg-white p-3 sm:grid-cols-3">
        <Field label={t('f.status')}>
          <Select value={status} options={[{ value: 'not_closed', label: t('cas.notClosed') }, ...av.options('case_status')]} placeholder={t('list.anyStatus')} onChange={e => setStatus(e.target.value)} />
        </Field>
        <Field label={t('f.risk')}>
          <Select value={risk} options={av.options('risk_level')} placeholder={t('cas.anyRisk')} onChange={e => setRisk(e.target.value)} />
        </Field>
        <Field label={t('f.class')}>
          <Lookup label={t('f.class')} value={cls} allLabel={t('ses.allClasses')} options={classes.map(c => ({ value: c.id, label: c.name }))} onChange={setCls} />
        </Field>
        <label className="inline-flex min-h-11 items-center gap-2 text-[15px] sm:col-span-3">
          <input type="checkbox" className="size-5 accent-forest" checked={overdueOnly} onChange={e => setOverdueOnly(e.target.checked)} />{t('cas.overdueOnly')}
        </label>
      </div>

      {shown.length === 0 ? <Notice>{t('cas.none')}</Notice> : (
        <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-white">
          {shown.map(({ c, next, overdue, who }) => (
            <li key={c.id}>
              <Link to={`/cases/${c.id}`} className="grid gap-x-4 gap-y-1 px-4 py-3 hover:bg-paper sm:grid-cols-[1.4fr_1fr_auto_auto] sm:items-center">
                <div className="min-w-0">
                  <p className="truncate font-medium">{who?.person.person_pii?.full_name ?? t('common.unnamed')}</p>
                  <p className="text-[13px] text-ink-soft">{who?.person.external_id ?? t('person.noId')} · {t('cas.openedOn', { date: fmtDate(c.opened_on) })}</p>
                </div>
                <p className="text-[15px]">{av.label('case_type', c.case_type)}</p>
                <p className={`text-[14px] tabular-nums ${overdue ? 'font-medium text-alert' : 'text-ink-soft'}`}>
                  {next?.due_on ? (overdue ? t('cas.overdueBy', { n: daysBetween(next.due_on, today) }) : t('cas.nextOn', { date: fmtDate(next.due_on) })) : c.status === 'closed' ? t('cas.closedOn', { date: fmtDate(c.closed_on) }) : t('cas.noneBooked')}
                </p>
                <div className="flex items-center gap-2">
                  {c.risk_level && <Badge value={`risk_${c.risk_level}`} label={av.label('risk_level', c.risk_level)} />}
                  <Badge value={c.status} label={av.label('case_status', c.status)} />
                  <ChevronRight aria-hidden className="hidden size-5 text-ink-soft sm:block" />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
