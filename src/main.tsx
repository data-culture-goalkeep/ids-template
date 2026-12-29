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

const qc = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } })

function Gate() {
  const { session, appUser, loading, error, signOut } = useSession()
  if (loading) return <p className="p-6 text-ink-soft">Loading…</p>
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
      <LangProvider>
        <SessionProvider>
          <BrowserRouter><Gate /></BrowserRouter>
        </SessionProvider>
      </LangProvider>
    </QueryClientProvider>
  </StrictMode>,
)
