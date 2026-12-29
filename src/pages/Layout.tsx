import { NavLink, Outlet } from 'react-router-dom'
import { useSession } from '../lib/session'
import { LANGS, useLang } from '../lib/lang'
import type { Lang } from '../lib/data'
import { useT } from '../lib/i18n'
import { OFFLINE } from '../lib/powersync'
import { SyncStatus } from '../components/SyncStatus'
import { track } from '../lib/analytics'

export function Layout() {
  const { appUser, signOut } = useSession()
  const { lang, setLang } = useLang()
  const t = useT()
  const link = ({ isActive }: { isActive: boolean }) =>
    `inline-flex min-h-11 items-center border-b-2 px-1 text-[15px] font-medium ${isActive ? 'border-marigold text-white' : 'border-transparent text-white/75 hover:text-white'}`
  return (
    <div className="min-h-full">
      <header className="bg-forest text-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-1 px-4 pt-3">
          <div className="mr-auto">
            <p className="text-[13px] text-white/70">{appUser?.client_name}</p>
            <p className="font-semibold">{t('app.title')}</p>
          </div>
          <label className="text-[13px] text-white/80">
            <span className="sr-only">{t('app.language')}</span>
            <select value={lang} onChange={e => { setLang(e.target.value as Lang); track('language_changed', { to: e.target.value }) }} className="min-h-9 rounded bg-forest-dark px-2 text-white">
              {LANGS.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}
            </select>
          </label>
          <button onClick={signOut} className="min-h-9 text-[13px] text-white/80 underline-offset-2 hover:underline">{t('app.signOut', { name: appUser?.display_name ?? '' })}</button>
        </div>
        <nav className="mx-auto flex max-w-5xl gap-6 px-4">
          <NavLink to="/" end className={link}>1 · {t('nav.all')}</NavLink>
          <NavLink to="/enroll" className={link}>2 · {t('nav.enroll')}</NavLink>
        </nav>
      </header>
      {OFFLINE && <SyncStatus />}
      <main className="mx-auto max-w-5xl px-4 py-6"><Outlet /></main>
    </div>
  )
}
