import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AuthSession as Session } from '../../lib/auth'
import { RaiseRequestContext } from '../../hooks/useRaiseRequest'
import { pageFor, type PageRef } from '../../lib/pageMeta'
import {
  IMAGE_TYPES,
  MAX,
  TYPE_LABEL,
  URGENCY_LABEL,
  checkForm,
  emptyForm,
  imageProblem,
  newRequestId,
  onThisPageLabel,
  pastedImageName,
  type RequestForm,
  type RequestType,
  type Urgency,
  userDisplayName,
} from '../../lib/raiseRequest'
import { sendRequest } from '../../lib/supportRequestsApi'

/**
 * Holds the app's one "Raise a request" panel, so what's typed survives
 * closing it, until it's sent or the page is reloaded. `page` is the page the
 * person is on now (the panel names it, and sends it if the toggle is on).
 */
export function RaiseRequestProvider({ page, session, children }: { page: PageRef; session: Session; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const openRaiseRequest = useCallback(() => setOpen(true), [])
  const value = useMemo(() => ({ openRaiseRequest }), [openRaiseRequest])
  return (
    <RaiseRequestContext.Provider value={value}>
      {children}
      {/* Mounted while closed, so the form keeps what was typed. */}
      <RaiseRequestPanel open={open} onClose={() => setOpen(false)} page={page} session={session} />
    </RaiseRequestContext.Provider>
  )
}

/** A row of mutually exclusive choices, like a toggle group. */
function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: Record<T, string>
  value: T | null
  onChange: (v: T) => void
}) {
  return (
    <fieldset className="rr-field">
      <legend className="rr-label">{label}</legend>
      <div className="rr-choices" role="radiogroup" aria-label={label}>
        {(Object.keys(options) as T[]).map(k => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={value === k}
            onClick={() => onChange(k)}
            className={`rr-choice${value === k ? ' active' : ''}`}
          >
            {options[k]}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

/**
 * "Raise a request": a right-hand panel opened from the sidebar or the header.
 * Screenshots can be pasted (Ctrl+V) anywhere in the form or attached with the
 * button under "What's the problem?".
 */
function RaiseRequestPanel({
  open,
  onClose,
  page,
  session,
}: {
  open: boolean
  onClose: () => void
  page: PageRef
  session: Session
}) {
  const [form, setForm] = useState<RequestForm>(emptyForm)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  // One id per form: a retry after a timeout or a double click never makes a second ticket.
  const [requestId, setRequestId] = useState(newRequestId)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const senderName = userDisplayName(session.user)
  const here = pageFor(page)

  const set = <K extends keyof RequestForm>(k: K, v: RequestForm[K]) => setForm(f => ({ ...f, [k]: v }))

  const close = useCallback(() => {
    if (busy) return
    // A "sent" note shouldn't greet the next request; an error stays with the unsent form.
    setMsg(m => (m?.ok ? null : m))
    onClose()
  }, [busy, onClose])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, close])

  /** Adds images, skipping anything that isn't one and saying why. */
  const addFiles = (incoming: File[]) => {
    if (incoming.length === 0) return
    const room = MAX.images - form.files.length
    const accepted: File[] = []
    let problem: string | null = null
    incoming.forEach((file, i) => {
      const p = imageProblem(file)
      if (p) problem = p
      else if (accepted.length < room) {
        const named =
          file.name && file.name !== 'image.png'
            ? file
            : new File([file], pastedImageName(file.type, form.files.length + i), { type: file.type })
        accepted.push(named)
      } else problem = `Attach at most ${MAX.images} screenshots.`
    })
    if (accepted.length) set('files', [...form.files, ...accepted])
    setMsg(problem ? { ok: false, text: problem } : null)
  }

  const onPaste = (e: React.ClipboardEvent) => {
    const images = Array.from(e.clipboardData.files).filter(f => f.type.startsWith('image/'))
    if (images.length === 0) return // plain text pastes as normal
    e.preventDefault()
    addFiles(images)
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    const problem = checkForm(form)
    if (problem) {
      setMsg({ ok: false, text: problem })
      return
    }
    setBusy(true)
    setMsg(null)
    const res = await sendRequest(form, { requestId, page: form.onThisPage ? here : null })
    setBusy(false)
    if (res.ok) {
      setMsg({ ok: true, text: `Request ${res.ticket} sent. The Braind team has it.` })
      setForm(emptyForm())
      setRequestId(newRequestId())
    } else {
      setMsg({ ok: false, text: res.error })
    }
  }

  if (!open) return null

  return (
    <div className="rr-overlay" onClick={e => e.target === e.currentTarget && close()}>
      <aside className="rr-panel" role="dialog" aria-modal="true" aria-labelledby="rr-title">
        <div className="rr-head">
          <div>
            <h2 id="rr-title">Raise a request</h2>
            <p>Goes straight to the Braind team as a ticket. For something broken right now, also email us.</p>
          </div>
          <button type="button" className="dp-close" onClick={close} aria-label="Close" disabled={busy}>
            <i className="fas fa-times"></i>
          </button>
        </div>

        <form id="raise-request-form" className="rr-body" onSubmit={submit} onPaste={onPaste} noValidate>
          <Choice
            label="What kind of request?"
            options={TYPE_LABEL}
            value={form.type}
            onChange={(v: RequestType) => set('type', v)}
          />

          <div className="rr-field">
            <label className="rr-label" htmlFor="rr-problem">What's the problem?</label>
            <div className="rr-box">
              <textarea
                id="rr-problem"
                rows={4}
                value={form.problem}
                maxLength={MAX.problem}
                onChange={e => set('problem', e.target.value)}
              />
              <div className="rr-box-foot">
                <button
                  type="button"
                  className="rr-attach"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={form.files.length >= MAX.images}
                >
                  <i className="fas fa-paperclip"></i> Attach screenshot
                </button>
                <span className="rr-hint">
                  or paste with <kbd>Ctrl</kbd>+<kbd>V</kbd>
                </span>
              </div>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept={IMAGE_TYPES.join(',')}
              multiple
              hidden
              onChange={e => {
                addFiles(Array.from(e.target.files ?? []))
                e.target.value = ''
              }}
            />
            {form.files.length > 0 ? (
              <ScreenshotList files={form.files} onRemove={i => set('files', form.files.filter((_, j) => j !== i))} />
            ) : (
              <p className="rr-hint">Screenshots help: PNG, JPG or WebP, up to 5 MB each.</p>
            )}
          </div>

          <div className="rr-field">
            <label className="rr-label" htmlFor="rr-wanted">What should happen instead?</label>
            <textarea
              id="rr-wanted"
              className="rr-input"
              rows={3}
              value={form.wanted}
              maxLength={MAX.wanted}
              onChange={e => set('wanted', e.target.value)}
            />
          </div>

          <div className="rr-field">
            <label className="rr-label" htmlFor="rr-example">
              Example <span className="rr-optional">(optional)</span>
            </label>
            <input
              id="rr-example"
              className="rr-input"
              value={form.example}
              maxLength={MAX.example}
              placeholder="Lead name, email or conversation"
              onChange={e => set('example', e.target.value)}
            />
          </div>

          <Choice
            label="How urgent?"
            options={URGENCY_LABEL}
            value={form.urgency}
            onChange={(v: Urgency) => set('urgency', v)}
          />

          <div className="rr-toggle-row">
            <button
              id="rr-on-this-page"
              type="button"
              role="switch"
              aria-checked={form.onThisPage}
              aria-labelledby="rr-on-this-page-label"
              onClick={() => set('onThisPage', !form.onThisPage)}
              className={`rr-switch${form.onThisPage ? ' on' : ''}`}
            >
              <span />
            </button>
            <div>
              <div id="rr-on-this-page-label" className="rr-label">{onThisPageLabel(form.type)}</div>
              <p className="rr-hint">{form.onThisPage ? `${here.title} page (${here.path})` : "The page won't be sent."}</p>
            </div>
          </div>

          {senderName && <p className="rr-hint">Sent as {senderName}</p>}

          {msg && (
            <div role={msg.ok ? 'status' : 'alert'} className={`rr-note ${msg.ok ? 'ok' : 'err'}`}>
              {msg.text}
            </div>
          )}
        </form>

        <div className="rr-foot">
          <button type="button" className="rr-btn" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="raise-request-form" className="rr-btn primary" disabled={busy}>
            <i className={busy ? 'fas fa-spinner fa-spin' : 'fas fa-paper-plane'}></i>
            {busy ? 'Sending…' : 'Send request'}
          </button>
        </div>
      </aside>
    </div>
  )
}

/** A stable key per attached file, so removing one doesn't remount the rest. */
const fileKeys = new WeakMap<File, number>()
let nextFileKey = 0
const keyFor = (file: File) => {
  if (!fileKeys.has(file)) fileKeys.set(file, nextFileKey++)
  return fileKeys.get(file)!
}

/** Thumbnails of the attached screenshots, each with a remove button. */
function ScreenshotList({ files, onRemove }: { files: File[]; onRemove: (index: number) => void }) {
  return (
    <ul className="rr-shots" aria-label="Attached screenshots">
      {files.map((file, i) => (
        <li key={keyFor(file)} className="rr-shot">
          <Thumbnail file={file} />
          <button type="button" className="rr-shot-x" onClick={() => onRemove(i)} aria-label={`Remove ${file.name}`}>
            <i className="fas fa-times"></i>
          </button>
        </li>
      ))}
      {files.length < MAX.images && (
        <li className="rr-shot empty">
          <i className="fas fa-image" aria-hidden></i>
          <span className="sr-only">Paste or attach another screenshot</span>
        </li>
      )}
    </ul>
  )
}

/**
 * One screenshot, opening full size in a new tab. The object URL is made and
 * revoked in the same effect, so StrictMode's double mount can't break it.
 */
function Thumbnail({ file }: { file: File }) {
  const linkRef = useRef<HTMLAnchorElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(file)
    if (linkRef.current) linkRef.current.href = url
    if (imgRef.current) imgRef.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])

  return (
    <a ref={linkRef} target="_blank" rel="noreferrer" title={file.name}>
      <img ref={imgRef} alt={file.name} />
    </a>
  )
}
