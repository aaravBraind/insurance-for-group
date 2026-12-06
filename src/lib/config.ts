// Where the dashboard's backend lives. Set in Amplify (VITE_* variables, read at build time).
//
// Since the move off Supabase and n8n Cloud (MIG-66) everything is on Braind's own platform:
//   VITE_API_URL          https://insurance-for-group.api.braind.io: /rest/v1 is PostgREST (the same data API Supabase
//                         ran) and /storage/v1 the screenshot storage, so supabase-js only changes its base URL.
//   VITE_AUTH_URL         https://insurance-for-group.auth-server.braind.io: Better Auth, which replaced Supabase Auth.
//   VITE_AUTH_TENANT      insurance-for-group (the Better Auth tenant, sent as X-Tenant-ID).
//   VITE_N8N_WEBHOOK_BASE https://n8n.braind.io/webhook: our n8n (raise / manage a request).
// VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are the old names; still read as a fallback for the API URL and key.

const env = import.meta.env

const trim = (value: unknown): string => String(value ?? '').trim().replace(/\/+$/, '')

/** Base URL of the data API (PostgREST at <API_URL>/rest/v1). */
export const API_URL = trim(env.VITE_API_URL) || trim(env.VITE_SUPABASE_URL)

/** supabase-js needs a non-empty key. PostgREST ignores it: the signed-in person's token is what counts. */
export const API_KEY = trim(env.VITE_API_ANON_KEY) || trim(env.VITE_SUPABASE_ANON_KEY) || 'anon'

/** Better Auth server for this dashboard's tenant. */
export const AUTH_URL = trim(env.VITE_AUTH_URL)

export const AUTH_TENANT = trim(env.VITE_AUTH_TENANT) || 'insurance-for-group'

/** Our n8n's webhook base. The paths are the same as on n8n Cloud. */
export const N8N_WEBHOOK_BASE = trim(env.VITE_N8N_WEBHOOK_BASE) || 'https://n8n.braind.io/webhook'

if (!API_URL) {
  throw new Error('Missing VITE_API_URL. Please check your .env.local file.')
}
