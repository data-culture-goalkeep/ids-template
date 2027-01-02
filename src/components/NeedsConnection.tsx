import { useEffect, useState } from 'react'
import { useT } from '../lib/i18n'

/** For a site without offline mode: says so when the connection drops, instead of leaving pages at "Loading…" unexplained. */
export function NeedsConnection() {
  const t = useT()
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const up = () => setOnline(true), down = () => setOnline(false)
    window.addEventListener('online', up); window.addEventListener('offline', down)
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down) }
  }, [])
  if (online) return null
  return (
    <div role="status" className="bg-marigold-soft py-2 text-[14px] text-ink">
      <p className="mx-auto max-w-5xl px-4">{t('sync.needsConnection')}</p>
    </div>
  )
}
