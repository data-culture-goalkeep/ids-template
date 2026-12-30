import { useMemo } from 'react'
import { useSession } from './session'
import { useRows } from './store'

/**
 * Which modules the signed-in person can open, from the client's settings (modules.enabled in client_config)
 * and their roles (role_module_access). With several roles, the most open access wins.
 * The database's row-level security still decides what they can actually read and write.
 */
export type Access = 'editable' | 'read_only' | 'hidden'
export type ModuleKey = 'core' | 'delivery' | 'education' | 'case' | 'mel_framework' | 'inventory' | 'finance' | 'staff' | 'livelihood' | 'visits' | 'feedback' | 'content' | 'admin'
const RANK: Record<Access, number> = { hidden: 0, read_only: 1, editable: 2 }

export function useModuleAccess() {
  const { appUser } = useSession()
  const client_id = appUser?.client_id
  const roles = useRows<{ id: string; name: string }>('app_role', { client_id }, { enabled: !!client_id })
  const rma = useRows<{ role_id: string; module: string; access: Access }>('role_module_access', { client_id }, { enabled: !!client_id })
  const cfg = useRows<{ setting_key: string; setting_value: unknown }>('client_config', { client_id, setting_key: 'modules.enabled' }, { enabled: !!client_id })
  const isLoading = roles.isLoading || rma.isLoading || cfg.isLoading
  const access = useMemo(() => {
    const mine = new Set((roles.data ?? []).filter(r => appUser?.roles.includes(r.name)).map(r => r.id))
    const enabled = cfg.data?.[0]?.setting_value
    const on = Array.isArray(enabled) ? new Set(enabled as string[]) : null
    return (m: ModuleKey): Access => {
      // Admin isn't a client feature to switch on or off; only roles decide who gets it.
      if (on && m !== 'admin' && !on.has(m)) return 'hidden'
      let best: Access = 'hidden'
      for (const r of rma.data ?? []) if (r.module === m && mine.has(r.role_id) && RANK[r.access] > RANK[best]) best = r.access
      return best
    }
  }, [roles.data, rma.data, cfg.data, appUser?.roles])
  // True once every lookup has answered without an error, so an empty result means "no access" rather than "couldn't check".
  const settled = !isLoading && !!roles.data && !!rma.data && !!cfg.data && !roles.error && !rma.error && !cfg.error
  return { isLoading, settled, access }
}
