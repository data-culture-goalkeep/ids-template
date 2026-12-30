import { HeartHandshake, Target } from 'lucide-react'
import type { Mod } from './Layout'

/** Menu entries for Cases & follow-ups and Indicators & targets (Dec 2026). */
export const MORE_MODULES = (t: (k: string, v?: Record<string, string | number>) => string): Mod[] => [
  { key: 'case', path: '/cases', icon: HeartHandshake, title: t('mod.cases'),
    tabs: [{ to: '/cases', label: t('nav.cases'), end: true }, { to: '/cases/new', label: t('nav.openCase') }] },
  { key: 'mel_framework', path: '/indicators', icon: Target, title: t('mod.indicators'),
    tabs: [{ to: '/indicators', label: t('nav.overview'), end: true }, { to: '/indicators/enter', label: t('nav.enterValues') }] },
]
