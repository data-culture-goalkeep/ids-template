import { useEffect, useState } from 'react'
import { useStatus } from '@powersync/react'
import { db, onUploadProblem, useHasSynced, type UploadProblem } from '../lib/powersync'
import { useT } from '../lib/i18n'

/** A thin strip under the header: offline, changes waiting to upload, or a change the server refused. Hidden when all is synced. */
export function SyncStatus() {
  const t = useT()
  const status = useStatus()
  const synced = useHasSynced()
  const [pending, setPending] = useState(0)
  const [online, setOnline] = useState(navigator.onLine)
  const [problem, setProblem] = useState<UploadProblem | null>(null)

  useEffect(() => {
    const up = () => setOnline(true), down = () => setOnline(false)
    window.addEventListener('online', up); window.addEventListener('offline', down)
    const timer = setInterval(async () => { const s = await db!.getUploadQueueStats(); setPending(s.count) }, 3000)
    const off = onUploadProblem(setProblem)
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); clearInterval(timer); off() }
  }, [])

  const offline = !online || !status.connected
  const downloadError = status.dataFlowStatus?.downloadError
  if (online && !synced) return (
    <div role="status" className={`py-2 text-[14px] ${downloadError ? 'bg-alert-soft text-alert' : 'bg-marigold-soft text-ink'}`}>
      <p className="mx-auto max-w-5xl px-4">{downloadError ? t('sync.error', { msg: downloadError.message }) : t('sync.first')}</p>
    </div>
  )
  if (problem) return (
    <div role="alert" className="bg-alert-soft py-2 text-[14px] text-alert">
      <div className="mx-auto flex max-w-5xl px-4 items-start justify-between gap-3">
        <span>A change couldn’t be saved on the server and was not kept: {problem.message}</span>
        <button className="min-h-9 shrink-0 underline" onClick={() => setProblem(null)}>OK</button>
      </div>
    </div>
  )
  if (!offline && pending === 0) return null
  return (
    <div role="status" className="bg-marigold-soft py-2 text-[14px] text-ink">
      <p className="mx-auto max-w-5xl px-4">{offline ? t('sync.offline') : ''}{offline && pending > 0 ? ' ' : ''}{pending > 0 ? t('sync.pending', { n: pending }) : ''}</p>
    </div>
  )
}
