import { useSession } from './session'
import { useRows } from './store'

type ConfigRow = { id: string; setting_key: string; setting_value: unknown }

/** Reads one client setting (client_config), with a default when it isn't set. Admins change these under Admin. */
export function useSetting<T>(key: string, fallback: T): T {
  const { appUser } = useSession()
  const rows = useRows<ConfigRow>('client_config', { client_id: appUser?.client_id, setting_key: key }, { enabled: !!appUser })
  const v = rows.data?.[0]?.setting_value
  return (v === undefined || v === null ? fallback : v) as T
}

