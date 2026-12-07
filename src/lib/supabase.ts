import { createClient } from '@supabase/supabase-js'
import { API_KEY, API_URL } from './config'
import { getApiToken } from './auth'

// supabase-js is kept for the data calls only: it talks to PostgREST at ${API_URL}/rest/v1 (Supabase's own data API,
// now run by Braind next to the RDS database) and to the screenshot storage at ${API_URL}/storage/v1. Every request
// carries the signed-in person's Better Auth token, so the database's grants and row level security decide what it can
// do. Sign-in itself is in ./auth (Better Auth); with accessToken set, supabase.auth must not be used (it throws).
// Realtime is not used: see ./realtimePoll.
export const supabase = createClient(API_URL, API_KEY, {
  accessToken: async () => await getApiToken(),
})
