import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Route, RouterProvider, Routes, useParams } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { qc } from './lib/queryClient'
import './index.css'
import { SessionProvider, useSession } from './lib/session'
import { LangProvider } from './lib/lang'
import { NotSetUp, SignIn } from './pages/SignIn'
import { Layout } from './pages/Layout'
import { Participants } from './pages/Participants'
import { Enroll } from './pages/Enroll'
import { Participant } from './pages/Participant'
import { SessionList } from './pages/sessions/SessionList'
import { SessionEdit } from './pages/sessions/SessionEdit'
import { Rounds } from './pages/assess/Rounds'
import { RoundClass } from './pages/assess/RoundClass'
import { AssessmentEntry } from './pages/assess/AssessmentEntry'
import { Admin } from './pages/admin/Admin'
import { CaseList } from './pages/cases/CaseList'
import { CaseNew } from './pages/cases/CaseNew'
import { CaseDetail } from './pages/cases/CaseDetail'
import { IndicatorOverview } from './pages/indicators/IndicatorOverview'
import { IndicatorEntry } from './pages/indicators/IndicatorEntry'
import { StockOverview } from './pages/stock/StockOverview'
import { StockMove } from './pages/stock/StockMove'
import { Distribute } from './pages/stock/Distribute'
import { StockChange } from './pages/stock/StockChange'
import { GrantsOverview } from './pages/grants/GrantsOverview'
import { Transactions } from './pages/grants/Transactions'
import { RecordTxn } from './pages/grants/RecordTxn'
import { StaffList } from './pages/staff/StaffList'
import { StaffNew } from './pages/staff/StaffNew'
import { StaffDetail } from './pages/staff/StaffDetail'
import { JobList } from './pages/jobs/JobList'
import { JobEdit } from './pages/jobs/JobEdit'
import { JobDetail } from './pages/jobs/JobDetail'
import { Placements } from './pages/jobs/Placements'
import { ModuleSetup } from './pages/shared/ModuleSetup'
import { OrgList } from './pages/shared/OrgList'
import { VisitList, VisitPage } from './pages/visits/Visits'
import { FeedbackList, FeedbackPage } from './pages/feedback/Feedback'
import { ContentDetail, ContentList } from './pages/content/Content'
function VisitById() { const { visitId } = useParams(); return <VisitPage id={visitId} /> }
function FeedbackById() { const { feedbackId } = useParams(); return <FeedbackPage id={feedbackId} /> }

function Employers() { const t = useT(); return <OrgList module="livelihood" role="employer" title={t('adm.employers')} sub={t('org.subEmployers')} addLabel={t('adm.addEmployer')} /> }
function GrantOrgs() { const t = useT(); return <OrgList module="finance" title={t('adm.orgs')} sub={t('org.sub')} addLabel={t('adm.addOrg')} /> }
function GrantSetup() {
  const t = useT(); const { section } = useParams()
  return <ModuleSetup module="finance" sections={['grants', 'budget-lines']} current={section} base="/grants/setup" title={t('grt.setupTitle')} intro={t('grt.setupSub')} />
}
import { PowerSyncContext } from '@powersync/react'
import { db } from './lib/powersync'
import { initAnalytics } from './lib/analytics'
import { useT } from './lib/i18n'
import { OFFLINE } from './lib/powersync'

initAnalytics()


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
        <Route path="sessions" element={<SessionList />} />
        <Route path="sessions/new" element={<SessionEdit />} />
        <Route path="sessions/:sessionId" element={<SessionEdit />} />
        <Route path="assessments" element={<Rounds />} />
        <Route path="assessments/:roundId" element={<RoundClass />} />
        <Route path="assessments/:roundId/:personId" element={<AssessmentEntry />} />
        <Route path="cases" element={<CaseList />} />
        <Route path="cases/new" element={<CaseNew />} />
        <Route path="cases/:caseId" element={<CaseDetail />} />
        <Route path="indicators" element={<IndicatorOverview />} />
        <Route path="indicators/enter" element={<IndicatorEntry />} />
        <Route path="stock" element={<StockOverview />} />
        <Route path="stock/move" element={<StockMove />} />
        <Route path="stock/distribute" element={<Distribute />} />
        <Route path="stock/changes/:moveId" element={<StockChange />} />
        <Route path="grants" element={<GrantsOverview />} />
        <Route path="grants/transactions" element={<Transactions />} />
        <Route path="grants/new" element={<RecordTxn />} />
        <Route path="staff" element={<StaffList />} />
        <Route path="staff/new" element={<StaffNew />} />
        <Route path="staff/:personId" element={<StaffDetail />} />
        <Route path="jobs" element={<JobList />} />
        <Route path="jobs/new" element={<JobEdit />} />
        <Route path="jobs/:jobId" element={<JobDetail />} />
        <Route path="jobs/:jobId/edit" element={<JobEdit />} />
        <Route path="jobs/placements" element={<Placements />} />
        <Route path="jobs/employers" element={<Employers />} />
        <Route path="grants/organisations" element={<GrantOrgs />} />
        <Route path="visits" element={<VisitList />} />
        <Route path="visits/new" element={<VisitPage />} />
        <Route path="visits/:visitId" element={<VisitById />} />
        <Route path="feedback" element={<FeedbackList />} />
        <Route path="feedback/new" element={<FeedbackPage />} />
        <Route path="feedback/:feedbackId" element={<FeedbackById />} />
        <Route path="content" element={<ContentList />} />
        <Route path="content/:itemId" element={<ContentDetail />} />
        <Route path="grants/setup" element={<GrantSetup />} />
        <Route path="grants/setup/:section" element={<GrantSetup />} />
        <Route path="admin" element={<Admin />} />
        <Route path="admin/:section" element={<Admin />} />
      </Route>
    </Routes>
  )
}

// A data router, so screens can warn before someone leaves unsaved changes (useBlocker). Gate decides the routes.
const router = createBrowserRouter([{ path: '*', element: <Gate /> }])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <PowerSyncContext.Provider value={db as any}>
        <LangProvider>
          <SessionProvider>
            <RouterProvider router={router} />
          </SessionProvider>
        </LangProvider>
      </PowerSyncContext.Provider>
    </QueryClientProvider>
  </StrictMode>,
)
