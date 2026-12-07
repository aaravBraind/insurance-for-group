import { useState, type FormEvent } from 'react'
import { changePassword, type AuthSession as Session } from '../../lib/auth'
import { userDisplayName } from '../../lib/raiseRequest'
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
        <AccountSettings session={session} />
      )}
    </>
  )
}

function AccountSettings({ session }: { session: Session }) {
  return (
    <>
      <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '16px' }}>Account Settings</h3>
      <div className="settings-card">
        <div className="settings-row">
          <span className="settings-label">Name</span>
          <span className="settings-val">{userDisplayName(session.user) || '—'}</span>
        </div>
        <div className="settings-row">
          <span className="settings-label">Email</span>
          <span className="settings-val">{session.user.email}</span>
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
      <ChangePasswordCard />
    </>
  )
}

const MIN_PASSWORD = 8

/** Change the signed-in person's password (Better Auth checks the current one). Other sessions stay signed in. */
function ChangePasswordCard() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const problem =
    !current || !next || !confirm ? null
      : next.length < MIN_PASSWORD ? `The new password needs at least ${MIN_PASSWORD} characters`
        : next === current ? 'The new password must be different from the current one'
          : next !== confirm ? 'The two new passwords do not match'
            : null
  const canSubmit = !!current && !!next && !!confirm && !problem && !busy

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!canSubmit) return
    setBusy(true)
    setError(null)
    setDone(false)
    try {
      await changePassword(current, next)
      setCurrent('')
      setNext('')
      setConfirm('')
      setDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update password')
    } finally {
      setBusy(false)
    }
  }

  const type = show ? 'text' : 'password'
  return (
    <>
      <h3 style={{ fontSize: '16px', fontWeight: 700, margin: '28px 0 16px' }}>Change password</h3>
      <form className="settings-card" onSubmit={submit} style={{ display: 'grid', gap: '12px' }}>
        <label style={{ display: 'grid', gap: '6px' }}>
          <span className="settings-label">Current password</span>
          <input className="rr-input" type={type} autoComplete="current-password" value={current}
            onChange={e => { setCurrent(e.target.value); setDone(false) }} />
        </label>
        <label style={{ display: 'grid', gap: '6px' }}>
          <span className="settings-label">New password</span>
          <input className="rr-input" type={type} autoComplete="new-password" value={next}
            onChange={e => { setNext(e.target.value); setDone(false) }} />
        </label>
        <label style={{ display: 'grid', gap: '6px' }}>
          <span className="settings-label">Confirm new password</span>
          <input className="rr-input" type={type} autoComplete="new-password" value={confirm}
            onChange={e => { setConfirm(e.target.value); setDone(false) }} />
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#7a8fa0' }}>
          <input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} /> Show passwords
        </label>
        {(problem || error) && (
          <div role="alert" style={{ fontSize: '13px', color: '#dc2626' }}>
            <i className="fas fa-exclamation-circle"></i> {error || problem}
          </div>
        )}
        {done && (
          <div role="status" style={{ fontSize: '13px', color: '#0A8754' }}>
            <i className="fas fa-check-circle"></i> Password changed. Use the new one next time you sign in.
          </div>
        )}
        <div>
          <button type="submit" className="rr-btn primary" disabled={!canSubmit}>
            {busy ? <><i className="fas fa-spinner fa-spin"></i> Saving…</> : <><i className="fas fa-key"></i> Change password</>}
          </button>
        </div>
      </form>
    </>
  )
}
