import { useEffect, useRef } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { CalendarCheck, ClipboardList, Menu, Users, X, type LucideIcon } from 'lucide-react'
import { useSession } from '../lib/session'
import { LANGS, useLang } from '../lib/lang'
import type { Lang } from '../lib/data'
import { useT } from '../lib/i18n'
import { OFFLINE } from '../lib/powersync'
import { SyncStatus } from '../components/SyncStatus'
import { track } from '../lib/analytics'
import { Select } from '../components/ui'
import { useModuleAccess, type ModuleKey } from '../lib/modules'

type Mod = { key: ModuleKey; path: string; icon: LucideIcon; title: string; tabs: { to: string; label: string; end?: boolean }[] }

/** The app's modules in menu order. Each module's own pages show as tabs under the header. */
export function useModules(): Mod[] {
  const t = useT()
  return [
    { key: 'core', path: '/', icon: Users, title: t('mod.participants'),
      tabs: [{ to: '/', label: t('nav.all'), end: true }, { to: '/enroll', label: t('nav.enroll') }] },
    { key: 'delivery', path: '/sessions', icon: CalendarCheck, title: t('mod.sessions'),
      tabs: [{ to: '/sessions', label: t('nav.sessions'), end: true }, { to: '/sessions/new', label: t('nav.logSession') }] },
    { key: 'education', path: '/assessments', icon: ClipboardList, title: t('mod.assessments'),
      tabs: [{ to: '/assessments', label: t('nav.rounds'), end: true }] },
  ]
}

const inModule = (m: Mod, path: string) => m.path === '/' ? path === '/' || path === '/enroll' || path.startsWith('/participant') : path.startsWith(m.path)

function ModuleLinks({ mods, onPick }: { mods: Mod[]; onPick?: () => void }) {
  const { pathname } = useLocation()
  return (
    <ul className="space-y-1">
      {mods.map(m => {
        const on = inModule(m, pathname)
        return (
          <li key={m.key}>
            <NavLink to={m.path} end={m.path === '/'} onClick={onPick} aria-current={on ? 'page' : undefined}
              className={`flex min-h-11 items-center gap-3 rounded-md px-3 text-[15px] font-medium ${on ? 'bg-forest text-white' : 'text-ink hover:bg-paper'}`}>
              <m.icon aria-hidden className="size-5 shrink-0" />{m.title}
            </NavLink>
          </li>
        )
      })}
    </ul>
  )
}

export function Layout() {
  const { appUser, signOut } = useSession()
  const { lang, setLang } = useLang()
  const t = useT()
  const { pathname } = useLocation()
  const { access } = useModuleAccess()
  const all = useModules()
  const mods = all.filter(m => access(m.key) !== 'hidden')
  const current = all.find(m => inModule(m, pathname)) ?? all[0]
  const drawer = useRef<HTMLDialogElement>(null)
  useEffect(() => { drawer.current?.close() }, [pathname])

  const tab = ({ isActive }: { isActive: boolean }) =>
    `inline-flex min-h-11 items-center whitespace-nowrap border-b-2 px-1 text-[15px] font-medium ${isActive ? 'border-marigold text-white' : 'border-transparent text-white/75 hover:text-white'}`
  return (
    <div className="min-h-full lg:grid lg:grid-cols-[15rem_1fr]">
      {/* Left menu on wide screens */}
      <aside className="hidden border-r border-line bg-white lg:block">
        <div className="sticky top-0 p-4">
          <p className="mb-1 px-3 text-[13px] text-ink-soft">{appUser?.client_name}</p>
          <p className="mb-4 px-3 font-semibold">Goalkeep IDS</p>
          <nav aria-label={t('nav.modules')}><ModuleLinks mods={mods} /></nav>
        </div>
      </aside>

      {/* Same menu as a drawer on phones */}
      <dialog ref={drawer} aria-label={t('nav.modules')}
        className="m-0 h-full max-h-none w-72 max-w-[85vw] bg-white p-4 backdrop:bg-ink/40 open:flex open:flex-col">
        <div className="mb-4 flex items-center justify-between">
          <div><p className="text-[13px] text-ink-soft">{appUser?.client_name}</p><p className="font-semibold">Goalkeep IDS</p></div>
          <button onClick={() => drawer.current?.close()} className="inline-flex size-11 items-center justify-center rounded-md hover:bg-paper" aria-label={t('nav.close')}><X className="size-5" /></button>
        </div>
        <nav aria-label={t('nav.modules')}><ModuleLinks mods={mods} onPick={() => drawer.current?.close()} /></nav>
      </dialog>

      <div className="min-w-0">
        <header className="bg-forest text-white">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-1 px-4 pt-3">
            <button onClick={() => drawer.current?.showModal()} aria-label={t('nav.openMenu')}
              className="-ml-2 inline-flex size-11 items-center justify-center rounded-md hover:bg-forest-dark lg:hidden"><Menu className="size-6" /></button>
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
          <nav aria-label={current.title} className="mx-auto flex max-w-5xl gap-6 overflow-x-auto px-4">
            {current.tabs.map((x, i) => <NavLink key={x.to} to={x.to} end={x.end} className={tab}>{i + 1} · {x.label}</NavLink>)}
          </nav>
        </header>
        {OFFLINE && <SyncStatus />}
        <main className="mx-auto max-w-5xl px-4 py-6"><Outlet /></main>
      </div>
    </div>
  )
}
