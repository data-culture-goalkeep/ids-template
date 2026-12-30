import { BookOpen, Briefcase, Footprints, HeartHandshake, IdCard, MessageSquareText, Package, Target, Wallet } from 'lucide-react'
import type { Mod } from './Layout'

/** Menu entries for the modules added after the first three (Dec 2026). */
export const MORE_MODULES = (t: (k: string, v?: Record<string, string | number>) => string): Mod[] => [
  { key: 'case', path: '/cases', icon: HeartHandshake, title: t('mod.cases'),
    tabs: [{ to: '/cases', label: t('nav.cases'), end: true, match: /^\/cases\/(?!new$)[^/]+$/ }, { to: '/cases/new', label: t('nav.openCase') }] },
  { key: 'mel_framework', path: '/indicators', icon: Target, title: t('mod.indicators'),
    tabs: [{ to: '/indicators', label: t('nav.overview'), end: true }, { to: '/indicators/enter', label: t('nav.enterValues') }] },
  { key: 'inventory', path: '/stock', icon: Package, title: t('mod.stock'),
    tabs: [{ to: '/stock', label: t('nav.overview'), end: true, match: /^\/stock\/changes\// }, { to: '/stock/distribute', label: t('nav.distribute') }, { to: '/stock/move', label: t('nav.recordMove') }] },
  { key: 'finance', path: '/grants', icon: Wallet, title: t('mod.grants'),
    tabs: [{ to: '/grants', label: t('nav.overview'), end: true }, { to: '/grants/transactions', label: t('nav.transactions') }, { to: '/grants/new', label: t('nav.recordTxn') }, { to: '/grants/setup', label: t('nav.grantSetup') }, { to: '/grants/organisations', label: t('adm.orgs') }] },
  { key: 'staff', path: '/staff', icon: IdCard, title: t('mod.staff'),
    tabs: [{ to: '/staff', label: t('nav.staff'), end: true, match: /^\/staff\/(?!new$)[^/]+$/ }, { to: '/staff/new', label: t('nav.addStaff') }] },
  { key: 'livelihood', path: '/jobs', icon: Briefcase, title: t('mod.jobs'),
    tabs: [{ to: '/jobs', label: t('nav.jobs'), end: true, match: /^\/jobs\/(?!new$|placements$|employers$)[^/]+/ }, { to: '/jobs/placements', label: t('nav.placements') }, { to: '/jobs/new', label: t('nav.addJob') }, { to: '/jobs/employers', label: t('nav.employers') }] },
  { key: 'visits', path: '/visits', icon: Footprints, title: t('mod.visits'),
    tabs: [{ to: '/visits', label: t('nav.visits'), end: true, match: /^\/visits\/(?!new$)[^/]+$/ }, { to: '/visits/new', label: t('nav.addVisit') }] },
  { key: 'feedback', path: '/feedback', icon: MessageSquareText, title: t('mod.feedback'),
    tabs: [{ to: '/feedback', label: t('nav.feedback'), end: true, match: /^\/feedback\/(?!new$)[^/]+$/ }, { to: '/feedback/new', label: t('nav.addFeedback') }] },
  { key: 'content', path: '/content', icon: BookOpen, title: t('mod.content'),
    tabs: [{ to: '/content', label: t('nav.content'), end: true, match: /^\/content\/[^/]+$/ }] },
]
