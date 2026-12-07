import { useEffect, useState, type ReactNode } from 'react'
import type { AuthSession as Session } from '../../lib/auth'
import { useIsAdmin, useSupportRequests } from '../../hooks/useSupportRequests'
import { pageFromSearch, type PageRef } from '../../lib/pageMeta'
import {
  STATUS_LABEL,
  TYPE_LABEL,
  URGENCY_LABEL,
  countByStatus,
  statusChangeText,
  type RequestStatus,
  type SupportRequest,
  type Urgency,
  userDisplayName,
} from '../../lib/raiseRequest'
import { manageRequest, screenshotUrls } from '../../lib/supportRequestsApi'
import { LoadingSpinner } from '../shared/LoadingSpinner'

type Filter = RequestStatus | 'all'
const FILTERS: Filter[] = ['open', 'fixed', 'wont_do', 'all']

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const short = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function StatusPill({ status }: { status: RequestStatus }) {
  return <span className={`rq-pill rq-${status}`}>{STATUS_LABEL[status]}</span>
}

function UrgencyPill({ urgency }: { urgency: Urgency }) {
  return <span className={`rq-pill${urgency === 'today' ? ' rq-today' : ' rq-quiet'}`}>{URGENCY_LABEL[urgency]}</span>
}

/**
 * Settings → Requests: every ticket raised with "Raise a request", kept live.
 * Admins (public.is_admin(); every signed-in user, decided 5 Dec 2026) review,
 * close or delete them. Anyone else would only ever see their own (row security).
 */
export function RequestsCard({ session, onNavigate }: { session: Session; onNavigate: (page: PageRef) => void }) {
  const { data: isAdmin, isLoading } = useIsAdmin()
  if (isLoading) return <LoadingSpinner />
  if (!isAdmin) {
    return (
      <div className="rq-card">
        <div className="gap-intro-title">Requests</div>
        <div className="gap-intro-sub">Only admins can see every request.</div>
      </div>
    )
  }
  return <RequestsList session={session} onNavigate={onNavigate} />
}

function RequestsList({ session, onNavigate }: { session: Session; onNavigate: (page: PageRef) => void }) {
  const { data: items = [], isLoading, error, refetch, patch } = useSupportRequests()
  const [filter, setFilter] = useState<Filter>('open')
  const [openId, setOpenId] = useState<number | null>(null)

  const counts = countByStatus(items)
  const shown = filter === 'all' ? items : items.filter(r => r.status === filter)
  const selected = items.find(r => r.id === openId) ?? null

  return (
    <div className="rq-card">
      <div className="gap-intro-title">Requests</div>
      <div className="gap-intro-sub">
        Bugs, changes and ideas raised with “Raise a request”. They are also posted to #int-insuranceforgroup-ivy in
        Slack. Mark each one fixed or not planned once it's dealt with.
      </div>

      <div className="rq-filters" role="tablist" aria-label="Show requests">
        {FILTERS.map(f => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={`rq-filter${filter === f ? ' active' : ''}`}
          >
            {f === 'all' ? 'All' : STATUS_LABEL[f]}
            <span>{counts[f]}</span>
          </button>
        ))}
      </div>

      {error ? (
        <div role="alert" className="rr-note err">
          Couldn't load requests: {error.message}{' '}
          <button type="button" className="gap-btn" onClick={() => refetch()}>Try again</button>
        </div>
      ) : isLoading ? (
        <LoadingSpinner />
      ) : shown.length === 0 ? (
        <div className="rq-empty">
          <i className="fas fa-inbox"></i>
          <div className="rq-empty-title">{filter === 'open' ? 'Nothing open' : 'No requests here'}</div>
          <div className="rr-hint">
            {filter === 'open' ? 'Every request has been dealt with.' : 'Requests show here once they are raised.'}
          </div>
        </div>
      ) : (
        <table className="conv-table rq-table">
          <thead>
            <tr>
              <th style={{ width: '56px' }}>#</th>
              <th>Request</th>
              <th>Urgency</th>
              <th>Raised</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(r => (
              <tr
                key={r.id}
                tabIndex={0}
                onClick={() => setOpenId(r.id)}
                onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setOpenId(r.id))}
              >
                <td className="rq-num">{r.id}</td>
                <td className="rq-main">
                  <div className="rq-type">{TYPE_LABEL[r.type]}</div>
                  <div className="rq-problem">{r.problem}</div>
                </td>
                <td><UrgencyPill urgency={r.urgency} /></td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <div>{r.reporter_name ?? r.reporter_email ?? 'Unknown'}</div>
                  <div className="rr-hint">{short(r.created_at)}</div>
                </td>
                <td><StatusPill status={r.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {selected && (
        <RequestDetail
          key={selected.id}
          request={selected}
          session={session}
          onClose={() => setOpenId(null)}
          onChanged={patch}
          onNavigate={page => {
            setOpenId(null)
            onNavigate(page)
          }}
        />
      )}
    </div>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="dp-section">
      <div className="dp-section-title">{label}</div>
      <div className="rq-row-body">{children}</div>
    </div>
  )
}

/** One ticket in full, with its screenshots and the status actions. */
function RequestDetail({
  request: r,
  session,
  onClose,
  onChanged,
  onNavigate,
}: {
  request: SupportRequest
  session: Session
  onClose: () => void
  onChanged: (id: number, change: Partial<SupportRequest> | null) => void
  onNavigate: (page: PageRef) => void
}) {
  const [busy, setBusy] = useState<RequestStatus | 'delete' | null>(null)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [urls, setUrls] = useState<string[] | null>(null)

  const paths = r.screenshots.join('|')
  useEffect(() => {
    if (!paths) return
    let cancelled = false
    screenshotUrls(paths.split('|')).then(u => {
      if (!cancelled) setUrls(u)
    })
    return () => {
      cancelled = true
    }
  }, [paths])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || busy) return
      if (confirmDelete) setConfirmDelete(false)
      else onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [busy, confirmDelete, onClose])

  async function setStatus(status: RequestStatus) {
    setBusy(status)
    const res = await manageRequest({ action: 'set_status', id: r.id, status })
    setBusy(null)
    if (!res.ok) {
      setNote({ ok: false, text: res.error })
      return
    }
    onChanged(r.id, {
      status,
      status_changed_at: new Date().toISOString(),
      status_changed_by: userDisplayName(session.user) || null,
      status_source: 'app',
    })
    setNote({ ok: !res.warning, text: res.warning ?? `Request #${r.id}: ${STATUS_LABEL[status]}` })
  }

  async function remove() {
    setBusy('delete')
    const res = await manageRequest({ action: 'delete', id: r.id })
    setBusy(null)
    setConfirmDelete(false)
    if (!res.ok) {
      setNote({ ok: false, text: res.error })
      return
    }
    onClose()
    onChanged(r.id, null)
  }

  const changed = statusChangeText(r)

  return (
    <div className="rr-overlay rq-overlay" onClick={e => e.target === e.currentTarget && busy == null && onClose()}>
      <aside className="rr-panel" role="dialog" aria-modal="true" aria-labelledby="rq-title">
        <div className="rr-head">
          <div>
            <h2 id="rq-title">Request #{r.id}: {TYPE_LABEL[r.type]}</h2>
            <p>Raised by {r.reporter_name ?? r.reporter_email ?? 'Unknown'} on {when(r.created_at)}</p>
          </div>
          <button type="button" className="dp-close" onClick={onClose} aria-label="Close" disabled={busy != null}>
            <i className="fas fa-times"></i>
          </button>
        </div>

        <div className="rq-detail-body">
          <div className="dp-section rq-badges">
            <StatusPill status={r.status} />
            <UrgencyPill urgency={r.urgency} />
            {changed && r.status_changed_at && (
              <span className="rr-hint">{changed} on {when(r.status_changed_at)}</span>
            )}
          </div>

          <Row label="What's the problem?"><p className="rq-text">{r.problem}</p></Row>
          <Row label="What should happen instead?"><p className="rq-text">{r.wanted}</p></Row>
          {r.example && <Row label="Example">{r.example}</Row>}
          <Row label="Where">
            {r.page_path ? (
              <button type="button" className="rq-link" onClick={() => onNavigate(pageFromSearch(r.page_path!))}>
                {r.page_title ?? r.page_path} page ({r.page_path})
              </button>
            ) : (
              <span className="rr-hint">Not given</span>
            )}
          </Row>
          <Row label="Slack">
            {r.slack_url ? (
              <a className="rq-link" href={r.slack_url} target="_blank" rel="noreferrer">
                Open the message in #int-insuranceforgroup-ivy <i className="fas fa-arrow-up-right-from-square"></i>
              </a>
            ) : r.slack_error ? (
              <span className="rq-error">Not posted: {r.slack_error}</span>
            ) : (
              <span className="rr-hint">No link yet</span>
            )}
          </Row>

          {r.screenshots.length > 0 && (
            <Row label={`Screenshots (${r.screenshots.length})`}>
              <div className="rq-shots">
                {urls == null && <i className="fas fa-spinner fa-spin rr-hint"></i>}
                {urls?.map((url, i) => (
                  <a key={url} href={url} target="_blank" rel="noreferrer">
                    <img src={url} alt={`Screenshot ${i + 1}`} />
                  </a>
                ))}
              </div>
            </Row>
          )}

          {note && (
            <div style={{ padding: '0 24px 16px' }}>
              <div role={note.ok ? 'status' : 'alert'} className={`rr-note ${note.ok ? 'ok' : 'err'}`}>{note.text}</div>
            </div>
          )}
        </div>

        <div className="rr-foot rq-foot">
          <button type="button" className="rr-btn danger" disabled={busy != null} onClick={() => setConfirmDelete(true)}>
            <i className="fas fa-trash"></i> Delete
          </button>
          <div style={{ display: 'flex', gap: '8px' }}>
            {r.status === 'open' ? (
              <>
                <button type="button" className="rr-btn" disabled={busy != null} onClick={() => setStatus('wont_do')}>
                  <i className={busy === 'wont_do' ? 'fas fa-spinner fa-spin' : 'fas fa-ban'}></i> Not planned
                </button>
                <button type="button" className="rr-btn primary" disabled={busy != null} onClick={() => setStatus('fixed')}>
                  <i className={busy === 'fixed' ? 'fas fa-spinner fa-spin' : 'fas fa-check'}></i> Mark fixed
                </button>
              </>
            ) : (
              <button type="button" className="rr-btn" disabled={busy != null} onClick={() => setStatus('open')}>
                <i className={busy === 'open' ? 'fas fa-spinner fa-spin' : 'fas fa-rotate-left'}></i> Reopen
              </button>
            )}
          </div>
        </div>
      </aside>

      {confirmDelete && (
        <div className="lead-modal-overlay rq-confirm" onClick={e => e.target === e.currentTarget && busy == null && setConfirmDelete(false)}>
          <div className="rq-confirm-box" role="alertdialog" aria-modal="true" aria-labelledby="rq-confirm-title">
            <h3 id="rq-confirm-title">Delete request #{r.id}?</h3>
            <p>
              It is removed from the dashboard with its screenshots, and its Slack message says it was deleted. This
              can't be undone.
            </p>
            <div className="rq-confirm-actions">
              <button type="button" className="rr-btn" disabled={busy != null} onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
              <button type="button" className="rr-btn danger-solid" disabled={busy != null} onClick={remove}>
                <i className={busy === 'delete' ? 'fas fa-spinner fa-spin' : 'fas fa-trash'}></i> Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
