import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { ids, supabase } from './supabase'
import { OFFLINE, clearSync, connectSync } from './powersync'
import { loadAppUserLocal } from './local'
import { identifyUser, resetUser } from './analytics'

export type AppUser = { id: string; client_id: string; display_name: string; client_name: string; roles: string[] }
type Ctx = { session: Session | null; appUser: AppUser | null; loading: boolean; error: string | null; signOut: () => Promise<void> }
const SessionCtx = createContext<Ctx>({ session: null, appUser: null, loading: true, error: null, signOut: async () => {} })

async function loadAppUser(s: Session): Promise<AppUser | null> {
  // Links an invited user (matched by Google email) to this login on first sign-in; no-op afterwards.
  // Offline mode: works without a connection once this device has synced, using the on-device copy.
  // Sign-in never waits for the download: online, the account comes from Supabase and syncing runs in the background.
  if (OFFLINE) {
    connectSync().catch(e => console.error('PowerSync could not start', e))
    if (!navigator.onLine) return loadAppUserLocal(s.user.id)
  }
  await ids().rpc('claim_app_user')
  const { data: auth } = await supabase.auth.getUser()
  const { data, error } = await ids()
    .from('app_user')
    .select('id, client_id, display_name, client:client_id(name), user_role!user_role_app_user_id_fkey(role:role_id(name))')
    .eq('auth_user_id', auth.user?.id ?? '')
    .eq('status', 'active')
    .limit(1)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  const d = data as any
  return {
    id: d.id, client_id: d.client_id, display_name: d.display_name, client_name: d.client?.name ?? '',
    roles: (d.user_role ?? []).map((r: any) => r.role?.name).filter(Boolean),
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [appUser, setAppUser] = useState<AppUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    let userId: string | null = null
    const apply = async (s: Session | null) => {
      setSession(s)
      userId = s?.user.id ?? null
      if (!s) { setAppUser(null); setLoading(false); return }
      setLoading(true)
      try { const u = await loadAppUser(s); if (alive) { setAppUser(u); setError(null); if (u) identifyUser(u) } }
      catch (e: any) { if (alive) setError(e.message ?? String(e)) }
      finally { if (alive) setLoading(false) }
    }
    supabase.auth.getSession().then(({ data }) => apply(data.session))
    // Supabase reports SIGNED_IN again whenever the tab regains focus and on token refresh. Only a different
    // person (or a sign-out) reloads the account; otherwise the new token is kept quietly, with no loading screen.
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'SIGNED_OUT' || (event === 'SIGNED_IN' && s?.user.id !== userId)) apply(s)
      else setSession(s)
    })
    return () => { alive = false; sub.subscription.unsubscribe() }
  }, [])

  const signOut = async () => { await clearSync(); resetUser(); await supabase.auth.signOut() }
  return <SessionCtx.Provider value={{ session, appUser, loading, error, signOut }}>{children}</SessionCtx.Provider>
}
export const useSession = () => useContext(SessionCtx)
