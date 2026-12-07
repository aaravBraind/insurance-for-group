import { useState, useEffect } from 'react'
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Sidebar } from './components/layout/Sidebar'
import { Header } from './components/layout/Header'
import { DetailPanel } from './components/layout/DetailPanel'
import { DashboardTab } from './components/tabs/DashboardTab'
import { LeadsTab } from './components/tabs/LeadsTab'
import { ConversationsTab } from './components/tabs/ConversationsTab'
import { ContactsTab } from './components/tabs/ContactsTab'
import { KnowledgeGapsTab } from './components/tabs/KnowledgeGapsTab'
import { ConflictCoverTab } from './components/tabs/ConflictCoverTab'
import { SettingsTab } from './components/tabs/SettingsTab'
import { LoginPage } from './components/auth/LoginPage'
import { RaiseRequestProvider } from './components/layout/RaiseRequestPanel'
import { LoadingSpinner } from './components/shared/LoadingSpinner'
import { useAuth } from './hooks/useAuth'
import { useStatuses } from './hooks/useStatuses'
import { useLeadById } from './hooks/useLeads'
import type { AuthSession as Session } from './lib/auth'
import type { TabId, LeadWithContact, DateRange } from './lib/types'
import { pageFromSearch, type PageRef, type SettingsSection } from './lib/pageMeta'
import { reportDataError } from './lib/sentry'

// Every failed load or save reaches Sentry (once, after react-query's retries).
const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: (error, query) => reportDataError('query', query.queryKey, error) }),
  mutationCache: new MutationCache({ onError: (error, _v, _c, mutation) => reportDataError('mutation', mutation.options.mutationKey, error) }),
})

function todayISO() {
  return new Date().toISOString().split('T')[0]
}

function daysAgoISO(n: number) {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d.toISOString().split('T')[0]
}

// Lets emails and Slack link to a page, e.g. Martin's weekly nudge opens
// ?tab=knowledge, a request's "Where" opens ?tab=settings&section=requests.
const INITIAL_PAGE = pageFromSearch(window.location.search)

function AppInner({ session }: { session: Session }) {
  const [activeTab, setActiveTab] = useState<TabId>(INITIAL_PAGE.tab)
  const [settingsSection, setSettingsSection] = useState<SettingsSection>(INITIAL_PAGE.section)
  const [selectedLead, setSelectedLead] = useState<LeadWithContact | null>(null)
  const [autoOpenSession, setAutoOpenSession] = useState<string | null>(null)
  const [openLeadId, setOpenLeadId] = useState<string | null>(null)
  const [dateRange, setDateRange] = useState<DateRange>({
    start: daysAgoISO(30),
    end: todayISO(),
  })
  const { data: statuses = [] } = useStatuses()

  // When the alerts panel asks to open a lead by id, fetch it and slot it
  // into the existing DetailPanel state.
  const { data: leadByIdData } = useLeadById(openLeadId)
  useEffect(() => {
    if (leadByIdData && leadByIdData.id === openLeadId) {
      setSelectedLead(leadByIdData)
      setOpenLeadId(null)
    }
  }, [leadByIdData, openLeadId])

  function navigate(page: PageRef) {
    setSelectedLead(null)
    setActiveTab(page.tab)
    setSettingsSection(page.section)
  }

  function handleViewConversation(sessionId: string) {
    setSelectedLead(null)
    setActiveTab('conversations')
    setAutoOpenSession(sessionId)
  }

  return (
    <RaiseRequestProvider page={{ tab: activeTab, section: settingsSection }} session={session}>
    <div className="container">
      <Sidebar activeTab={activeTab} onTabChange={setActiveTab} />
      <div className="main-content">
        <Header
          activeTab={activeTab}
          dateRange={dateRange}
          onDateRangeChange={setDateRange}
          onOpenLeadById={setOpenLeadId}
          session={session}
        />
        <div className="content">
          {activeTab === 'dashboard' && (
            <DashboardTab onOpenLead={setSelectedLead} dateRange={dateRange} />
          )}
          {activeTab === 'leads' && (
            <LeadsTab onOpenLead={setSelectedLead} dateRange={dateRange} />
          )}
          {activeTab === 'conversations' && (
            <ConversationsTab
              dateRange={dateRange}
              autoOpenSession={autoOpenSession}
              onAutoOpenHandled={() => setAutoOpenSession(null)}
            />
          )}
          {activeTab === 'contacts' && <ContactsTab dateRange={dateRange} />}
          {activeTab === 'knowledge' && <KnowledgeGapsTab />}
          {activeTab === 'conflict-cover' && <ConflictCoverTab />}
          {activeTab === 'settings' && (
            <SettingsTab
              section={settingsSection}
              onSectionChange={setSettingsSection}
              session={session}
              onNavigate={navigate}
            />
          )}
        </div>
      </div>

      {selectedLead && (
        <DetailPanel
          lead={selectedLead}
          statuses={statuses}
          onClose={() => setSelectedLead(null)}
          onViewConversation={handleViewConversation}
        />
      )}
    </div>
    </RaiseRequestProvider>
  )
}

function AuthWrapper() {
  const session = useAuth()
  if (session === undefined) return <LoadingSpinner />
  if (session === null) return <LoginPage />
  return <AppInner session={session} />
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthWrapper />
    </QueryClientProvider>
  )
}
