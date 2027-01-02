import { useEffect, useLayoutEffect, useRef } from 'react'
import { UnsavedProvider } from '../lib/unsaved'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { CalendarCheck, ClipboardList, PanelLeft, PanelLeftClose, PanelLeftOpen, Settings, Users, type LucideIcon } from 'lucide-react'
import { useSession } from '../lib/session'
import { LANGS, useLang } from '../lib/lang'
import type { Lang } from '../lib/data'
import { useT } from '../lib/i18n'
import { OFFLINE } from '../lib/powersync'
import { SyncStatus } from '../components/SyncStatus'
import { NeedsConnection } from '../components/NeedsConnection'
import { track } from '../lib/analytics'
import { Select } from '../components/ui'
import { useModuleAccess, type ModuleKey } from '../lib/modules'
import { CASEWORK, MORE_MODULES, OUTCOME_MODULES } from './modules'
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarInset, SidebarMenu,
  SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarRail, useSidebar,
} from '@/components/shadcn/sidebar'

/**
 * A menu entry. `keys` and `paths` let one entry hold several access-controlled parts (Case work = cases + visits);
 * `stage` places it under its theory-of-change heading in the menu; `tabKey` names it in the browser tab.
 */
export type Stage = 'reach' | 'activities' | 'outcomes' | 'listening'
export type Mod = { key: ModuleKey; path: string; icon: LucideIcon; title: string; tabs: Tab[]; group?: 'admin'; keys?: ModuleKey[]; paths?: string[]; stage?: Stage; tabKey?: string }
/** A header tab. `match` marks it current for other paths too (the Admin settings tab covers every settings page). `key` hides it from roles without that part. */
export type Tab = { to: string; label: string; end?: boolean; match?: RegExp; key?: ModuleKey }

/**
 * The app's modules in menu order, following a program's theory of change: who it reaches, what goes in and what is
 * done, then what changes (outcomes and impact), then what people say about it. Each module's own pages show as tabs.
 */
export function useModules(): Mod[] {
  const t = useT()
  return [
    { key: 'core', path: '/', icon: Users, title: t('mod.participants'), stage: 'reach',
      tabs: [{ to: '/', label: t('nav.all'), end: true, match: /^\/participant\// }, { to: '/enroll', label: t('nav.enroll') }] },
    ...MORE_MODULES(t),
    { key: 'delivery', path: '/sessions', icon: CalendarCheck, title: t('mod.sessions'), stage: 'activities',
      tabs: [{ to: '/sessions', label: t('nav.sessions'), end: true, match: /^\/sessions\/(?!new$)[^/]+$/ }, { to: '/sessions/new', label: t('nav.logSession') }] },
    CASEWORK(t),
    { key: 'education', path: '/assessments', icon: ClipboardList, title: t('mod.assessments'), stage: 'outcomes',
      tabs: [{ to: '/assessments', label: t('nav.rounds'), match: /^\/assessments/ }] },
    ...OUTCOME_MODULES(t),
    { key: 'admin', path: '/admin', icon: Settings, title: t('mod.admin'), group: 'admin',
      tabs: [{ to: '/admin/access', label: t('adm.modulesAccess'), match: /^\/admin\/?$/ }, { to: '/admin/lists', label: t('adm.lists') }, { to: '/admin/users', label: t('adm.users') },
        { to: '/admin/schools', label: t('adm.moduleSettings'), match: /^\/admin\/(?!access|lists|users)[\w-]+/ }] },
  ]
}

const inModule = (m: Mod, path: string) => m.path === '/' ? path === '/' || path === '/enroll' || path.startsWith('/participant')
  : (m.paths ?? [m.path]).some(p => path === p || path.startsWith(p + '/'))
/** The menu entry is open to the person if any of its parts is. */
export const modKeys = (m: Mod): ModuleKey[] => m.keys ?? [m.key]

// The menu stays as the person left it (open or icons only), on this browser.
const SIDEBAR_COOKIE = 'sidebar_state'
const startOpen = () => !document.cookie.split('; ').includes(`${SIDEBAR_COOKIE}=false`)

/** Opens the menu panel on phones and tablets; on wide screens the menu has its own collapse button. */
function MobileMenuButton() {
  const t = useT()
  const { toggleSidebar, openMobile } = useSidebar()
  return (
    <button onClick={toggleSidebar} aria-label={t('nav.openMenu')} aria-expanded={openMobile}
      className="-ml-2 inline-flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-forest-dark lg:hidden">
      <PanelLeft aria-hidden className="size-5" />
    </button>
  )
}

/** Collapse to icons, or expand again: sits in the menu's own header. */
function CollapseButton() {
  const t = useT()
  const { toggleSidebar, open, isMobile } = useSidebar()
  if (isMobile) return null
  const Icon = open ? PanelLeftClose : PanelLeftOpen
  return (
    <button onClick={toggleSidebar} aria-label={open ? t('nav.collapse') : t('nav.expand')} aria-expanded={open} title={open ? t('nav.collapse') : t('nav.expand')}
      className="inline-flex size-10 shrink-0 items-center justify-center rounded-md text-ink-soft hover:bg-sidebar-accent hover:text-ink">
      <Icon aria-hidden className="size-5" />
    </button>
  )
}

function ModuleMenu({ mods }: { mods: Mod[] }) {
  const { pathname } = useLocation()
  const { isMobile, setOpenMobile } = useSidebar()
  const t = useT()
  const group = (list: Mod[], label: string) => list.length > 0 && (
    <SidebarGroup>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {list.map(m => {
            const on = inModule(m, pathname)
            return (
              <SidebarMenuItem key={m.key}>
                <SidebarMenuButton asChild isActive={on} tooltip={m.title}
                  className="h-11 gap-3 px-3 text-[15px] data-[active=true]:bg-forest data-[active=true]:text-white group-data-[collapsible=icon]:size-11! group-data-[collapsible=icon]:p-3!">
                  <NavLink to={m.path} end={m.path === '/'} aria-current={on ? 'page' : undefined} onClick={() => isMobile && setOpenMobile(false)}>
                    <m.icon aria-hidden className="size-5!" /><span className="group-data-[collapsible=icon]:hidden">{m.title}</span>
                  </NavLink>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
  const stages: Stage[] = ['reach', 'activities', 'outcomes', 'listening']
  return <>{stages.map(st => <div key={st}>{group(mods.filter(m => !m.group && m.stage === st), t(`nav.stage.${st}`))}</div>)}{group(mods.filter(m => m.group === 'admin'), t('nav.settings'))}</>
}

export function Layout() {
  return <SidebarProvider defaultOpen={startOpen()} className="min-h-full"><Shell /></SidebarProvider>
}

function Shell() {
  const { appUser, signOut } = useSession()
  const { lang, setLang } = useLang()
  const t = useT()
  const { pathname } = useLocation()
  const headerRef = useHeaderHeight()
  const { access, settled } = useModuleAccess()
  const all = useModules()
  const mods = all.filter(m => modKeys(m).some(k => access(k) !== 'hidden'))
    .map(m => ({ ...m, tabs: m.tabs.filter(x => !x.key || access(x.key) !== 'hidden') }))
  // Roles with no module (funder viewers, until funder reports are built) get a page saying so instead of empty screens.
  const none = settled && mods.length === 0
  const current = none ? { title: 'Goalkeep IDS', tabs: [] as Tab[] } : mods.find(m => inModule(m, pathname)) ?? all.find(m => inModule(m, pathname)) ?? all[0]
  // Browser tab: "IDS · <one-word name>", so open tabs can be told apart. In a joined module it names the part (Visits).
  const curMod = none ? null : (all.find(m => inModule(m, pathname)) ?? all[0])
  const part = curMod?.keys ? curMod.tabs.find(x => x.key && (pathname === x.to || pathname.startsWith(x.to + '/')))?.key : undefined
  const tabKey = none ? null : part ?? curMod?.tabKey ?? curMod?.key
  useEffect(() => { document.title = tabKey ? `IDS · ${t('tab.' + tabKey)}` : 'Goalkeep IDS' }, [tabKey, t])

  const tab = ({ isActive }: { isActive: boolean }) =>
    `inline-flex min-h-11 items-center whitespace-nowrap border-b-2 px-1 text-[15px] font-medium ${isActive ? 'border-marigold text-white' : 'border-transparent text-white/75 hover:text-white'}`
  return (
    <>
      <Sidebar collapsible="icon" aria-label={t('nav.modules')}>
        <SidebarHeader>
          <div className="flex items-center gap-2 px-1 py-1 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:px-0">
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-md bg-forest text-[13px] font-bold text-white">IDS</span>
            <div className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
              <p className="truncate font-semibold leading-tight">Goalkeep IDS</p>
              <p className="truncate text-[13px] text-ink-soft">{appUser?.client_name}</p>
            </div>
            <CollapseButton />
          </div>
        </SidebarHeader>
        <SidebarContent><nav aria-label={t('nav.modules')}><ModuleMenu mods={mods} /></nav></SidebarContent>
        <SidebarRail />
      </Sidebar>

      <SidebarInset className="min-w-0 bg-paper">
        <header ref={headerRef} className="sticky top-0 z-30 bg-forest text-white shadow-[0_1px_0_rgba(0,0,0,0.08)]">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-1 px-4 pt-3">
            <MobileMenuButton />
            <div className="mr-auto min-w-0">
              <p className="truncate text-[13px] text-white/70 lg:hidden">{appUser?.client_name}</p>
              <p className="font-semibold">{current.title}</p>
            </div>
            <label className="text-[13px] text-white/80">
              <span className="sr-only">{t('app.language')}</span>
              <Select tone="dark" density="sm" value={lang} options={LANGS} onChange={e => { setLang(e.target.value as Lang); track('language_changed', { to: e.target.value }) }} />
            </label>
            <button onClick={signOut} className="min-h-9 text-[13px] text-white/80 underline-offset-2 hover:underline">{t('app.signOut', { name: appUser?.display_name ?? '' })}</button>
          </div>
          <nav aria-label={current.title} className="mx-auto flex w-full min-w-0 max-w-5xl gap-6 overflow-x-auto px-4">
            {current.tabs.map(x => { const on = !!x.match?.test(pathname); return <NavLink key={x.to} to={x.to} end={x.end} {...(on ? { 'aria-current': 'page' as const } : {})} className={({ isActive }) => tab({ isActive: isActive || on })}>{x.label}</NavLink> })}
          </nav>
        </header>
        {OFFLINE ? <SyncStatus /> : <NeedsConnection />}
        <div className="mx-auto w-full max-w-5xl px-4 py-6">{none ? <NoModules funder={!!appUser?.roles.includes('funder_viewer')} /> : <UnsavedProvider><Outlet /></UnsavedProvider>}</div>
      </SidebarInset>
    </>
  )
}

function NoModules({ funder }: { funder: boolean }) {
  const t = useT()
  return (
    <section className="mx-auto max-w-xl rounded-lg border border-line bg-white p-6" aria-labelledby="none-h">
      <h1 id="none-h" className="text-xl font-bold">{funder ? t('home.funderTitle') : t('home.noneTitle')}</h1>
      <p className="mt-2 text-ink-soft">{funder ? t('home.funderBody') : t('home.noneBody')}</p>
    </section>
  )
}

/**
 * The header stays pinned while the page scrolls (the menu button must always be reachable on a phone).
 * Its height goes into --app-header so sticky table headers sit just below it rather than under it.
 */
function useHeaderHeight() {
  const ref = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const set = () => document.documentElement.style.setProperty('--app-header', `${el.offsetHeight}px`)
    set()
    const ro = new ResizeObserver(set)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return ref
}
