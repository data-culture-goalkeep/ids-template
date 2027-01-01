import { BookOpen, Briefcase, HeartHandshake, IdCard, MessageSquareText, Target, Wallet } from 'lucide-react'
import type { Mod } from './Layout'

/**
 * Menu entries for the modules added after the first three (Dec 2026), grouped by theory-of-change stage (Jan 2027).
 * Case work joins Cases and Visits; Resources joins Content and Stock. Each part keeps its own access setting (`key` on
 * a tab), so a role can have Visits without Cases; the menu entry shows if any of its parts is open to the person.
 */
export const MORE_MODULES = (t: (k: string, v?: Record<string, string | number>) => string): Mod[] => [
  { key: 'staff', path: '/staff', icon: IdCard, title: t('mod.staff'), stage: 'activities',
    tabs: [{ to: '/staff', label: t('nav.staff'), end: true, match: /^\/staff\/(?!new$)[^/]+$/ }, { to: '/staff/new', label: t('nav.addStaff') }] },
  { key: 'finance', path: '/grants', icon: Wallet, title: t('mod.grants'), stage: 'activities',
    tabs: [{ to: '/grants', label: t('nav.overview'), end: true }, { to: '/grants/transactions', label: t('nav.transactions') }, { to: '/grants/new', label: t('nav.recordTxn') }, { to: '/grants/setup', label: t('nav.grantSetup') }, { to: '/grants/organisations', label: t('adm.orgs') }] },
  { key: 'content', keys: ['content', 'inventory'], paths: ['/content', '/stock'], path: '/content', icon: BookOpen, title: t('mod.resources'), tabKey: 'resources', stage: 'activities',
    tabs: [{ to: '/content', label: t('nav.content'), end: true, match: /^\/content\/[^/]+$/, key: 'content' },
      { to: '/stock', label: t('nav.stock'), end: true, match: /^\/stock\/changes\//, key: 'inventory' }, { to: '/stock/distribute', label: t('nav.distribute'), key: 'inventory' }, { to: '/stock/move', label: t('nav.recordMove'), key: 'inventory' }] },
]
export const CASEWORK = (t: (k: string, v?: Record<string, string | number>) => string): Mod =>
  ({ key: 'case', keys: ['case', 'visits'], paths: ['/cases', '/visits'], path: '/cases', icon: HeartHandshake, title: t('mod.casework'), tabKey: 'casework', stage: 'activities',
    tabs: [{ to: '/cases', label: t('nav.cases'), end: true, match: /^\/cases\/(?!new$)[^/]+$/, key: 'case' }, { to: '/cases/new', label: t('nav.openCase'), key: 'case' },
      { to: '/visits', label: t('nav.visits'), end: true, match: /^\/visits\/(?!new$)[^/]+$/, key: 'visits' }, { to: '/visits/new', label: t('nav.addVisit'), key: 'visits' }] })
export const OUTCOME_MODULES = (t: (k: string, v?: Record<string, string | number>) => string): Mod[] => [
  { key: 'livelihood', path: '/jobs', icon: Briefcase, title: t('mod.jobs'), stage: 'outcomes',
    tabs: [{ to: '/jobs', label: t('nav.jobs'), end: true, match: /^\/jobs\/(?!new$|placements$|employers$)[^/]+/ }, { to: '/jobs/placements', label: t('nav.placements') }, { to: '/jobs/new', label: t('nav.addJob') }, { to: '/jobs/employers', label: t('nav.employers') }] },
  { key: 'mel_framework', path: '/indicators', icon: Target, title: t('mod.indicators'), stage: 'outcomes',
    tabs: [{ to: '/indicators', label: t('nav.overview'), end: true }, { to: '/indicators/enter', label: t('nav.enterValues') }] },
  { key: 'feedback', path: '/feedback', icon: MessageSquareText, title: t('mod.feedback'), stage: 'listening',
    tabs: [{ to: '/feedback', label: t('nav.feedback'), end: true, match: /^\/feedback\/(?!new$)[^/]+$/ }, { to: '/feedback/new', label: t('nav.addFeedback') }] },
]
