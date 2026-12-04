import * as Sentry from '@sentry/react'
import { supabase } from './supabase'

// Not a secret: a DSN only lets a browser send events to this Sentry project.
const DSN = 'https://bb3b2c5653dc7a2a0ab84d65afac47af@o4512259010658304.ingest.de.sentry.io/4512513601306704'

// Short commit id, set by vite.config.ts (same value the source map upload uses).
declare const __SENTRY_RELEASE__: string | undefined

// Plain-English names for react-query keys, used in issue titles and the `action` tag.
const QUERY_LABEL: Record<string, string> = {
  stats: 'Dashboard stats',
  dashboard_alerts: 'Alerts',
  leads: 'Leads',
  lead: 'Lead details',
  statuses: 'Lead statuses',
  contacts: 'Contacts',
  conversations: 'Conversations',
  'conversation-messages': 'Conversation messages',
  'conversation-sources': 'Conversation sources',
  'lead-sessions': 'Lead conversations',
  'lead-channels-map': 'Lead channels',
  followup_schedule: 'Follow-ups',
  translate: 'Translation',
  ivy_kb_gap_cards: 'Knowledge gaps board',
  ivy_kb_retrievals: 'Knowledge gap questions',
  cc_bookings: 'Conflict Cover bookings',
  cc_events: 'Conflict Cover timeline',
  cc_next_of_kin: 'Conflict Cover next of kin',
  support_requests: 'Requests (Settings)',
  is_admin: 'Admin check',
}

const MUTATION_LABEL: Record<string, string> = {
  'create-lead': 'Create lead',
  'update-lead-status': 'Update lead status',
  'mark-alert-read': 'Mark alert read',
  'mark-all-alerts-read': 'Mark all alerts read',
  'resolve-gap-card': 'Answer knowledge gap',
  'demo-lead': 'Save demo lead',
}

let started = false

export function initSentry(): void {
  if (started) return
  if (!import.meta.env.PROD && import.meta.env.VITE_SENTRY_DEV !== '1') return
  started = true
  try {
    Sentry.init({
      dsn: DSN,
      release: typeof __SENTRY_RELEASE__ === 'string' ? __SENTRY_RELEASE__ : undefined,
      environment: import.meta.env.PROD ? 'production' : 'development',
      // Collect nothing about leads or the browser beyond the error itself.
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
        stackFrameVariables: false,
      },
      beforeBreadcrumb(b) {
        if (b.category === 'console') return null // the app logs lead data to the console
        if ((b.category === 'fetch' || b.category === 'xhr') && typeof b.data?.url === 'string') {
          b.data.url = safeUrl(b.data.url)
        }
        if (b.category === 'navigation') {
          if (typeof b.data?.from === 'string') b.data.from = safeUrl(b.data.from)
          if (typeof b.data?.to === 'string') b.data.to = safeUrl(b.data.to)
        }
        return b
      },
      beforeSend(event) {
        if (event.request?.url) event.request.url = safeUrl(event.request.url)
        if (event.request) delete event.request.query_string
        return event
      },
    })
    Sentry.setTag('host', window.location.host)

    // Signed-in staff email only, nothing else about the user.
    supabase.auth.onAuthStateChange((_e, session) => {
      const email = session?.user?.email ?? null
      Sentry.setUser(email ? { email } : null)
      Sentry.setTag('who', email ?? undefined)
    })
  } catch {
    // Monitoring must never break the app.
  }
}

/** Drops query strings and fragments (Supabase URLs carry filters with lead data). */
function safeUrl(url: string): string {
  try {
    const u = new URL(url, window.location.origin)
    return `${u.origin}${u.pathname}`
  } catch {
    return url.split(/[?#]/)[0]
  }
}

/**
 * Reports a failed react-query load or save, titled in plain words
 * ("Leads failed to load", "Update lead status failed"), one issue per key.
 */
export function reportDataError(kind: 'query' | 'mutation', key: unknown, error: unknown): void {
  if (!started) return
  try {
    const name = Array.isArray(key) && typeof key[0] === 'string' ? key[0] : 'unknown'
    const label = kind === 'query' ? QUERY_LABEL[name] ?? name : MUTATION_LABEL[name] ?? name
    const title = kind === 'query' ? `${label} failed to load` : `${label} failed`
    const original = error instanceof Error ? error : new Error(String(error))

    const synthetic = new Error(original.message || 'Unknown error')
    synthetic.name = title
    if (original.stack) synthetic.stack = original.stack.replace(/^[^\n]*/, `${title}: ${synthetic.message}`)

    Sentry.withScope((scope) => {
      scope.setTag('action', label)
      scope.setTag(kind, name)
      const code = (original as { code?: unknown }).code
      if (typeof code === 'string' && code) scope.setTag('error_code', code)
      scope.setFingerprint([kind, name])
      Sentry.captureException(synthetic)
    })
  } catch {
    // never break the app
  }
}

export const SentryErrorBoundary = Sentry.ErrorBoundary
export const reactErrorHandler = Sentry.reactErrorHandler
