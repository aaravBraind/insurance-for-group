import type { AuthSession as Session } from '../../lib/auth'
import type { PageRef, SettingsSection } from '../../lib/pageMeta'
import { RequestsCard } from '../settings/RequestsCard'

interface SettingsTabProps {
  section: SettingsSection
  onSectionChange: (s: SettingsSection) => void
  session: Session
  onNavigate: (page: PageRef) => void
}

const SECTIONS: { id: SettingsSection; label: string; icon: string }[] = [
  { id: 'account', label: 'Account', icon: 'fa-user' },
  { id: 'requests', label: 'Requests', icon: 'fa-inbox' },
]

export function SettingsTab({ section, onSectionChange, session, onNavigate }: SettingsTabProps) {
  return (
    <>
      <div className="camp-tabs">
        {SECTIONS.map(s => (
          <button
            key={s.id}
            type="button"
            className={`camp-tab${section === s.id ? ' active' : ''}`}
            onClick={() => onSectionChange(s.id)}
          >
            <i className={`fas ${s.icon}`} style={{ marginRight: '6px' }}></i>{s.label}
          </button>
        ))}
      </div>
      {section === 'requests' ? (
        <RequestsCard session={session} onNavigate={onNavigate} />
      ) : (
        <AccountSettings />
      )}
    </>
  )
}

function AccountSettings() {
  return (
    <>
      <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '16px' }}>Account Settings</h3>
      <div className="settings-card">
        <div className="settings-row">
          <span className="settings-label">Name</span>
          <span className="settings-val">Hugh</span>
        </div>
        <div className="settings-row">
          <span className="settings-label">Email</span>
          <span className="settings-val">Hugh@InsuranceForGroup.co.uk</span>
        </div>
        <div className="settings-row">
          <span className="settings-label">Organisation</span>
          <span className="settings-val">InsuranceForGroup (Kent)</span>
        </div>
        <div className="settings-row">
          <span className="settings-label">Plan</span>
          <span className="settings-val">Ivy Front-End Intelligence</span>
        </div>
        <div className="settings-row">
          <span className="settings-label">WhatsApp Status</span>
          <span className="settings-val" style={{ color: '#0A8754' }}>
            <i className="fas fa-check-circle"></i> Verified
          </span>
        </div>
      </div>
    </>
  )
}
