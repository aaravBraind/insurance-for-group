import { supabase } from './supabase'
import { webhookAuthHeaders } from './auth'
import { N8N_WEBHOOK_BASE } from './config'
import { pollChanges } from './realtimePoll'
import type { RequestForm, RequestStatus, SupportRequest } from './raiseRequest'

/**
 * The calls behind "Raise a request" and Settings → Requests: the n8n
 * workflows "IFG requests - raise" and "- manage"
 * (support_requests/build_support_request_workflows.py in IFG-Workflows), the
 * support_requests table (migrations/ifg_support_requests.sql) and its private
 * screenshot bucket.
 *
 * The webhooks are open and their URLs ship in this bundle; what protects them
 * is the caller's own Better Auth session token, which the workflows check with
 * the auth server's get-session (and is_admin(), for manage). Since MIG-66 they
 * run on our n8n (VITE_N8N_WEBHOOK_BASE), on the same paths.
 */

export type SendResult = { ok: true; ticket: string } | { ok: false; error: string }
export type ManageResult = { ok: true; warning: string | null } | { ok: false; error: string }

/** Where the request was raised, sent only when the "this page" toggle is on. */
export interface RequestPage {
  path: string
  title: string
}

const SEND_FAILED = "Couldn't send your request. Please try again; if it keeps failing, email the Braind team."
const SAVE_FAILED = "Couldn't save that. Please try again."

const RAISE_WEBHOOK = 'ifg-raise-request'
const MANAGE_WEBHOOK = 'ifg-manage-request'
export const SCREENSHOT_BUCKET = 'request-screenshots'

/**
 * Posts to a workflow with the caller's session token. A refusal comes back as
 * `{ ok: false, error }` in plain words; anything else (n8n's own "Error in
 * workflow", a network failure) becomes `fallback`.
 */
async function callWorkflow(
  path: string,
  body: BodyInit,
  fallback: string,
  json: boolean,
): Promise<Record<string, unknown> & { ok: boolean; error: string }> {
  const auth = webhookAuthHeaders()
  if (!auth.Authorization) return { ok: false, error: 'Please sign in again.' }
  let res: Response
  try {
    res = await fetch(`${N8N_WEBHOOK_BASE}/${path}`, {
      method: 'POST',
      headers: { ...auth, ...(json ? { 'Content-Type': 'application/json' } : {}) },
      body,
    })
  } catch {
    return { ok: false, error: fallback }
  }
  const reply = await res.json().catch(() => null)
  const result = (Array.isArray(reply) ? reply[0] : reply) as Record<string, unknown> | null
  if (result?.ok === true && res.ok) return { ...result, ok: true, error: '' }
  const error = typeof result?.error === 'string' && result.error ? result.error : fallback
  return { ok: false, error }
}

/**
 * Sends the form to "IFG requests - raise", which saves it and posts it to
 * Slack. `requestId` stays the same for retries of one form.
 */
export async function sendRequest(f: RequestForm, ctx: { requestId: string; page: RequestPage | null }): Promise<SendResult> {
  const body = new FormData()
  body.append(
    'payload',
    JSON.stringify({
      request_id: ctx.requestId,
      type: f.type,
      problem: f.problem.trim(),
      wanted: f.wanted.trim(),
      example: f.example.trim(),
      urgency: f.urgency,
      page: ctx.page,
    }),
  )
  // One field per file (screenshot_0 … screenshot_4), so n8n keeps each one.
  f.files.forEach((file, i) => body.append(`screenshot_${i}`, file, file.name))

  const r = await callWorkflow(RAISE_WEBHOOK, body, SEND_FAILED, false)
  if (r.ok && typeof r.ticket === 'string') return { ok: true, ticket: r.ticket }
  return { ok: false, error: r.ok ? SEND_FAILED : r.error }
}

/** Changes a ticket's status or deletes it; its Slack message follows. Admins only. */
export async function manageRequest(
  body: { action: 'set_status'; id: number; status: RequestStatus } | { action: 'delete'; id: number },
): Promise<ManageResult> {
  const r = await callWorkflow(MANAGE_WEBHOOK, JSON.stringify(body), SAVE_FAILED, true)
  if (r.ok) return { ok: true, warning: typeof r.warning === 'string' ? r.warning : null }
  return { ok: false, error: r.error }
}

/**
 * Signed links to a ticket's screenshots, for an hour. Admins only (is_admin()).
 * Served by the data API's /storage/v1 (S3 behind a Supabase-Storage-compatible route), so this call is unchanged.
 */
export async function screenshotUrls(paths: string[]): Promise<string[]> {
  if (!paths.length) return []
  const { data } = await supabase.storage.from(SCREENSHOT_BUCKET).createSignedUrls(paths, 3600)
  return (data ?? []).map(d => d.signedUrl).filter((u): u is string => !!u)
}

/** Every ticket the caller may read (admins: all), newest first. */
export async function fetchSupportRequests(): Promise<SupportRequest[]> {
  const { data, error } = await supabase
    .from('support_requests')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(500)
  if (error) throw error
  return (data as SupportRequest[]) ?? []
}

/** Whether the signed-in person is an admin, as the database decides (public.is_admin()). */
export async function fetchIsAdmin(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_admin')
  if (error) throw error
  return data === true
}

/**
 * Changes to support_requests: a change by another admin (or the workflow
 * saving a ticket's Slack link) shows on an open Requests page without a
 * reload. Polled every 15 s (our data API has no realtime); the poll reads
 * through row security like any other call.
 */
export function subscribeToSupportRequests(
  onChange: (change: { type: 'upsert'; row: SupportRequest } | { type: 'delete'; id: number }) => void,
): () => void {
  const poll = pollChanges<SupportRequest>({
    intervalMs: 15_000,
    fetchRows: fetchSupportRequests,
    onChanges: changes => {
      for (const c of changes) {
        if (c.eventType === 'DELETE') {
          const id = c.old.id
          if (typeof id === 'number') onChange({ type: 'delete', id })
        } else {
          onChange({ type: 'upsert', row: c.new as unknown as SupportRequest })
        }
      }
    },
  })
  return () => poll.unsubscribe()
}
