import { apiGet, apiPost } from "@/lib/apiClient";

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  role: string;
  isFirstLogin?: boolean;
};

/** Lightweight marker cookie for Next.js middleware (JWT is HttpOnly on the API domain). */
export const SESSION_COOKIE_NAME = "propninja_session";
export const SESSION_COOKIE_VALUE = "1";

const USER_KEY = "propninja_user";
/** Align with refresh-token lifetime so middleware stays valid while refresh works. */
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

function sessionCookieAttributes(maxAge = SESSION_MAX_AGE_SECONDS) {
  const secure =
    typeof window !== "undefined" && window.location.protocol === "https:" ? "; secure" : "";
  return `path=/; max-age=${maxAge}; samesite=lax${secure}`;
}

export function setSessionCookie() {
  if (typeof document === "undefined") return;
  document.cookie = `${SESSION_COOKIE_NAME}=${SESSION_COOKIE_VALUE}; ${sessionCookieAttributes()}`;
}

export function clearSessionCookie() {
  if (typeof document === "undefined") return;
  document.cookie = `${SESSION_COOKIE_NAME}=; path=/; max-age=0; samesite=lax`;
}

/** Backfill cookie for sessions created before middleware shipped. */
export function ensureSessionCookie() {
  if (getSession()) setSessionCookie();
}

/** JWT is stored in an HttpOnly cookie — not readable from JavaScript. */
export function getToken(): string | null {
  return null;
}

let cachedRaw: string | null | undefined;
let cachedUser: SessionUser | null = null;
const sessionListeners = new Set<() => void>();

function readStoredUser(): SessionUser | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(USER_KEY);
  if (raw === cachedRaw) return cachedUser;
  cachedRaw = raw;
  if (!raw) {
    cachedUser = null;
    return null;
  }
  try {
    cachedUser = JSON.parse(raw) as SessionUser;
  } catch {
    cachedUser = null;
  }
  return cachedUser;
}

function publishSession() {
  cachedRaw = undefined;
  for (const listener of sessionListeners) listener();
}

/** Stable snapshot for useSyncExternalStore. The same object is returned until storage changes. */
export function subscribeSession(listener: () => void) {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

export function getSession(): SessionUser | null {
  return readStoredUser();
}

export function setAuth(_token: string, user: SessionUser) {
  localStorage.removeItem("propninja_token");
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  setSessionCookie();
  publishSession();
}

export function clearSession() {
  localStorage.removeItem("propninja_token");
  localStorage.removeItem(USER_KEY);
  clearSessionCookie();
  publishSession();
}

/** Revoke HttpOnly API session and clear local web session state. */
export async function logoutSession() {
  try {
    await apiPost("/api/auth/logout", {});
  } catch {
    // Best-effort — clear local state even if API is unreachable
  }
  clearSession();
}

export function isAuthenticated() {
  return Boolean(getSession());
}

let currentUserFlight: Promise<SessionUser | null> | null = null;

async function loadCurrentUser(): Promise<SessionUser | null> {
  try {
    const user = await apiGet<SessionUser>("/api/auth/me");
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    publishSession();
    return getSession();
  } catch {
    return getSession();
  }
}

/**
 * Refresh the cached user from GET /api/auth/me (uses HttpOnly session cookie).
 * Sidebar, topbar, and the page each call this on mount; one in-flight request serves all of them.
 * The result is not cached after it settles, so a later navigation still sees a role change.
 */
export async function fetchCurrentUser(): Promise<SessionUser | null> {
  if (!getSession()) return null;
  if (!currentUserFlight) {
    currentUserFlight = loadCurrentUser().finally(() => {
      currentUserFlight = null;
    });
  }
  return currentUserFlight;
}
