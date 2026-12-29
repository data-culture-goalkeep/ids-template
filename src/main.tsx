import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import './index.css'
import { SessionProvider, useSession } from './lib/session'
import { LangProvider } from './lib/lang'
import { NotSetUp, SignIn } from './pages/SignIn'
import { Layout } from './pages/Layout'
import { Participants } from './pages/Participants'
import { Enroll } from './pages/Enroll'
import { Participant } from './pages/Participant'
import { PowerSyncContext } from '@powersync/react'
import { db } from './lib/powersync'
import { initAnalytics } from './lib/analytics'
import { useT } from './lib/i18n'
import { OFFLINE } from './lib/powersync'

initAnalytics()

// In offline mode most lookups read the device copy, so they must run even with no connection.
// TanStack Query otherwise pauses every query while offline.
const qc = new QueryClient({ defaultOptions: {
  queries: { retry: 1, refetchOnWindowFocus: false, networkMode: OFFLINE ? 'always' : 'online' },
  mutations: { networkMode: OFFLINE ? 'always' : 'online' },
} })

function Gate() {
  const { session, appUser, loading, error, signOut } = useSession()
  const t = useT()
  if (loading) return <p className="p-6 text-ink-soft">{OFFLINE && session ? t('sync.first') : t('common.loading')}</p>
  if (!session) return <SignIn />
  if (!appUser) return <NotSetUp email={session.user.email} onSignOut={signOut} error={error} />
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Participants />} />
        <Route path="enroll" element={<Enroll />} />
        <Route path="participant/:personId" element={<Participant />} />
      </Route>
    </Routes>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <PowerSyncContext.Provider value={db as any}>
        <LangProvider>
          <SessionProvider>
            <BrowserRouter><Gate /></BrowserRouter>
          </SessionProvider>
        </LangProvider>
      </PowerSyncContext.Provider>
    </QueryClientProvider>
  </StrictMode>,
)
