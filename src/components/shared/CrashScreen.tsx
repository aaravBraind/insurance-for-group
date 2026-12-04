// Shown instead of a blank page when a render error escapes; the error is already in Sentry.
export function CrashScreen({ eventId }: { eventId?: string }) {
  return (
    <div className="login-page">
      <div className="login-card" style={{ textAlign: 'center' }}>
        <div style={{ fontSize: '18px', fontWeight: 700, marginBottom: '8px' }}>
          Something went wrong on this page
        </div>
        <div style={{ fontSize: '13px', color: '#7a8fa0', marginBottom: '24px' }}>
          It has been reported to the team. Reloading usually fixes it.
        </div>
        <button type="button" className="login-btn" style={{ width: '100%' }} onClick={() => window.location.reload()}>
          <i className="fas fa-redo"></i> Reload
        </button>
        {eventId && (
          <div style={{ fontSize: '11px', color: '#9aa8b5', marginTop: '16px' }}>
            Reference: {eventId.slice(0, 8)}
          </div>
        )}
      </div>
    </div>
  )
}
