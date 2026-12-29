import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useSession } from '../lib/session'
import { useSetup } from '../lib/data'
import { createEnrollment, emptyForm } from '../lib/enrollment'
import { EnrollmentFields } from '../components/EnrollmentFields'
import { Notice } from '../components/ui'

export function Enroll() {
  const { appUser } = useSession()
  const setup = useSetup(appUser?.client_id)
  const nav = useNavigate(), qc = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  if (setup.isLoading) return <p>Loading…</p>
  const year = setup.data?.currentYear
  if (!year || !appUser) return <Notice kind="error">No current academic year is set up. Ask your admin to add one.</Notice>
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Enroll someone</h1>
        <p className="text-ink-soft">For {year.name}. Fields marked * are required.</p>
      </div>
      <EnrollmentFields mode="new" defaults={emptyForm()} sites={setup.data!.sites} cohorts={setup.data!.cohorts} yearId={year.id} error={error}
        onSubmit={async v => {
          setError(null)
          try {
            const pid = await createEnrollment(v, { clientId: appUser.client_id, yearId: year.id, cohorts: setup.data!.cohorts })
            await qc.invalidateQueries({ queryKey: ['enrollments'] })
            nav(`/participant/${pid}?saved=new`)
          } catch (e: any) { setError(e.message) }
        }} />
    </div>
  )
}
