import { useSession } from '../lib/session'
import { useRows } from '../lib/store'
import { useT } from '../lib/i18n'

type Stamped = { created_at?: string | null; created_by?: string | null; updated_at?: string | null; last_updated_by?: string | null }
type U = { id: string; display_name: string | null; attributes?: { system?: boolean } | null }

const when = (iso: string | null | undefined) => iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : null

/**
 * Who made a record and who last changed it, as read-only text at the foot of a detail page or form.
 * Names come from app_user; the system account (imports, seed data) shows as "the system".
 */
export function AuditInfo({ row: given, className = '' }: { row: object | null | undefined; className?: string }) {
  const row = given as Stamped | null | undefined
  const t = useT()
  const { appUser } = useSession()
  const users = useRows<U>('app_user', { client_id: appUser?.client_id }, { enabled: !!appUser?.client_id && !!row })
  if (!row || (!row.created_at && !row.updated_at)) return null
  const who = (id: string | null | undefined) => {
    if (!id) return t('audit.unknown')
    const u = users.data?.find(x => x.id === id)
    if (!u) return t('audit.unknown')
    if (u.attributes?.system) return t('audit.system')
    return u.id === appUser?.id ? t('audit.you', { name: u.display_name ?? '' }) : u.display_name ?? t('audit.unknown')
  }
  const changed = row.updated_at && row.updated_at !== row.created_at
  return (
    <dl className={`grid gap-x-6 gap-y-1 border-t border-line pt-3 text-[13px] text-ink-soft sm:grid-cols-2 ${className}`} aria-label={t('audit.title')}>
      <div className="flex flex-wrap gap-x-1"><dt>{t('audit.created')}</dt><dd className="text-ink">{when(row.created_at) ?? '—'}</dd><dd>{t('audit.by', { name: who(row.created_by) })}</dd></div>
      <div className="flex flex-wrap gap-x-1"><dt>{t('audit.updated')}</dt>
        {changed ? <><dd className="text-ink">{when(row.updated_at)}</dd><dd>{t('audit.by', { name: who(row.last_updated_by) })}</dd></> : <dd>{t('audit.notChanged')}</dd>}
      </div>
    </dl>
  )
}
