import { AUTH_TENANT, AUTH_URL } from './config';

/**
 * Sign-in with Braind's Better Auth server (Braind-IO/better-auth-server), tenant VITE_AUTH_TENANT. Replaces Supabase
 * Auth. The 3 users and their passwords were imported from Supabase with the same user ids.
 *
 * Same approach as MyLifeInsurance-Dashboard (src/lib/auth.ts): the auth server is on another site than the
 * dashboard, so its cookie is not used. The session token is kept in localStorage and sent as `Authorization: Bearer`
 * (Better Auth's bearer plugin). For the data API it is exchanged for a short-lived token (GET /api/auth/token: ES256,
 * 15 minutes, sub = user id, role authenticated), cached until shortly before expiry. The n8n webhooks get the session
 * token itself and check it with GET /api/auth/get-session.
 */

const TOKEN_KEY = 'ifg.session_token';

export interface AuthUser {
  id: string;
  email: string;
  /** When the login was made (Better Auth createdAt; kept from Supabase by the import). */
  created_at?: string;
  /** Same shape as Supabase's user_metadata, so userDisplayName() keeps working: Better Auth's `name`. */
  user_metadata?: { name?: string };
}

export interface AuthSession {
  user: AuthUser;
}

type Listener = (session: AuthSession | null) => void;
const listeners = new Set<Listener>();

function readToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function writeToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Private mode or blocked storage: the session lasts until the tab closes.
  }
}

function headers(token?: string | null): Record<string, string> {
  const h: Record<string, string> = { 'X-Tenant-ID': AUTH_TENANT };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

function emit(session: AuthSession | null): void {
  for (const listener of listeners) {
    try { listener(session); } catch { /* one listener must not stop the others */ }
  }
}

/** Short-lived API token, shared by every caller; one request at a time. */
let apiToken: { value: string; expiresAt: number } | null = null;
let apiTokenRequest: Promise<string | null> | null = null;

function forgetSession(): void {
  writeToken(null);
  apiToken = null;
  emit(null);
}

/** Seconds-since-epoch `exp` of a JWT, in ms; 0 when it can't be read. */
function expiryOf(jwt: string): number {
  try {
    const payload = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const exp = JSON.parse(atob(payload.padEnd(payload.length + ((4 - (payload.length % 4)) % 4), '='))).exp;
    return typeof exp === 'number' ? exp * 1000 : 0;
  } catch {
    return 0;
  }
}

/** The signed-in person, or null. A session the server no longer knows is dropped. */
export async function getSession(): Promise<AuthSession | null> {
  const token = readToken();
  if (!token || !AUTH_URL) return null;
  let response: Response;
  try {
    response = await fetch(`${AUTH_URL}/api/auth/get-session`, { headers: headers(token) });
  } catch {
    return null; // auth server unreachable: show the sign-in page, keep the token for the next try
  }
  if (response.status === 401) { writeToken(null); apiToken = null; return null; }
  if (!response.ok) return null;
  const body = await response.json().catch(() => null);
  const user = body?.user;
  if (!user?.id) { writeToken(null); apiToken = null; return null; }
  return {
    user: {
      id: String(user.id),
      email: String(user.email ?? ''),
      created_at: user.createdAt ? String(user.createdAt) : undefined,
      user_metadata: user.name ? { name: String(user.name) } : {},
    },
  };
}

/** Email + password sign-in. Throws an Error whose message can be shown to the person. */
export async function signIn(email: string, password: string): Promise<AuthSession> {
  if (!AUTH_URL) throw new Error('Sign-in is not configured for this site');
  let response: Response;
  try {
    response = await fetch(`${AUTH_URL}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { ...headers(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
  } catch {
    throw new Error('The sign-in service could not be reached. Try again in a moment.');
  }
  if (!response.ok) {
    if (response.status >= 500) throw new Error('The sign-in service had a problem. Try again in a moment.');
    throw new Error('Invalid email or password');
  }
  const body = await response.json().catch(() => null);
  const token = response.headers.get('set-auth-token') || (typeof body?.token === 'string' ? body.token : '');
  if (!token) throw new Error('Signed in, but no session came back. Try again.');
  writeToken(token);
  apiToken = null;
  const session = await getSession();
  if (!session) throw new Error('Signed in, but the session could not be read. Try again.');
  emit(session);
  return session;
}

/** Sign out here and on the server (best effort). */
export async function signOut(): Promise<void> {
  const token = readToken();
  forgetSession();
  if (token && AUTH_URL) {
    await fetch(`${AUTH_URL}/api/auth/sign-out`, {
      method: 'POST',
      headers: { ...headers(token), 'Content-Type': 'application/json' },
      body: '{}',
    }).catch(() => undefined);
  }
}

/** Change the signed-in person's password. Better Auth asks for the current one. Throws a showable Error. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const token = readToken();
  if (!token || !AUTH_URL) throw new Error('Your session has expired. Please log in again.');
  let response: Response;
  try {
    response = await fetch(`${AUTH_URL}/api/auth/change-password`, {
      method: 'POST',
      headers: { ...headers(token), 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword, revokeOtherSessions: false }),
    });
  } catch {
    throw new Error('The sign-in service could not be reached. Try again in a moment.');
  }
  if (response.ok) return;
  if (response.status === 401) { forgetSession(); throw new Error('Your session has expired. Please log in again.'); }
  if (response.status >= 500) throw new Error('The sign-in service had a problem. Try again in a moment.');
  const body = await response.json().catch(() => null);
  const code = String(body?.code ?? '');
  if (code === 'INVALID_PASSWORD') throw new Error('Your current password is not correct');
  if (code === 'PASSWORD_TOO_SHORT') throw new Error('The new password is too short (at least 8 characters)');
  throw new Error(body?.message || 'Failed to update password');
}

/** Called with the new session on sign-in, and with null on sign-out or when the session ends. */
export function onAuthChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * Token for the data API (PostgREST), or null when signed out.
 * Cached and refreshed 30 s before it expires, so a page's many calls share one token request.
 */
export async function getApiToken(): Promise<string | null> {
  if (apiToken && Date.now() < apiToken.expiresAt - 30_000) return apiToken.value;
  if (apiTokenRequest) return apiTokenRequest;
  const session = readToken();
  if (!session || !AUTH_URL) return null;
  apiTokenRequest = (async () => {
    try {
      const response = await fetch(`${AUTH_URL}/api/auth/token`, { headers: headers(session) });
      if (response.status === 401) { forgetSession(); return null; } // session ended: back to the sign-in page
      if (!response.ok) throw new Error(`auth token ${response.status}`);
      const value = (await response.json())?.token;
      if (typeof value !== 'string' || !value) throw new Error('auth token missing');
      apiToken = { value, expiresAt: expiryOf(value) || Date.now() + 60_000 };
      return value;
    } finally {
      apiTokenRequest = null;
    }
  })();
  return apiTokenRequest;
}

/**
 * Headers for the n8n webhooks (raise / manage a request): the session token, which the workflow checks with
 * GET <auth>/api/auth/get-session (and the tenant id, so the workflow can pass it on). Empty when signed out.
 */
export function webhookAuthHeaders(): Record<string, string> {
  const token = readToken();
  return token ? headers(token) : {};
}
