import { NavLink } from 'react-router-dom'
import { useSession } from '../../lib/session'
import { useT } from '../../lib/i18n'
import { useModuleAccess, type ModuleKey } from '../../lib/modules'
import { useMoreAdmin } from '../admin/more'
import { Notice } from '../../components/ui'

/**
 * The setup lists a module depends on (employers, funders, grants), opened from inside the module rather than Admin.
 * Anyone who can edit the module can add and change them; everyone else sees them read-only.
 */
export function ModuleSetup({ module, sections, current, base, title, intro }: { module: ModuleKey; sections: string[]; current?: string; base: string; title: string; intro?: string }) {
  const t = useT()
  const { appUser } = useSession()
  const all = useMoreAdmin(t, appUser?.client_id)
  const { access, isLoading } = useModuleAccess()
  if (isLoading) return <p>{t('common.loading')}</p>
  if (access(module) === 'hidden') return <Notice kind="error">{t('mod.noAccess')}</Notice>
  const list = sections.map(id => all.find(s => s.id === id)!).filter(Boolean)
  const sec = list.find(s => s.id === current) ?? list[0]
  return (
    <div className="space-y-4">
      {list.length > 1 ? <div><h1 className="text-2xl font-bold">{title}</h1>{intro && <p className="text-ink-soft">{intro}</p>}</div> : <h1 className="sr-only">{title}</h1>}
      {list.length > 1 && (
        <nav aria-label={title} className="flex flex-wrap gap-2">
          {list.map(s => (
            <NavLink key={s.id} to={`${base}/${s.id}`} aria-current={s.id === sec.id ? 'page' : undefined}
              className={`inline-flex min-h-10 items-center rounded-full border px-4 text-[14px] font-medium ${s.id === sec.id ? 'border-forest bg-forest text-white' : 'border-line bg-white text-ink hover:bg-paper'}`}>{s.label}</NavLink>
          ))}
        </nav>
      )}
      {access(module) !== 'editable' && <Notice>{t('mod.readOnly')}</Notice>}
      {sec.render(access(module) === 'editable')}
    </div>
  )
}
