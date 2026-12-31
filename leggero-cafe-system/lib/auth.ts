export const AUTH_STORAGE_KEY = "leggero:auth";
export const AUTH_SESSION_CHANGE_EVENT = "leggero:auth-session-changed";

export interface AuthSession {
  token: string;
  user: Record<string, unknown>;
  signedInAt: string;
}

export function getAuthSession(): AuthSession | null {
  if (typeof window === "undefined") return null;

  window.localStorage.removeItem(AUTH_STORAGE_KEY);
  const raw = window.sessionStorage.getItem(AUTH_STORAGE_KEY);
  if (!raw) return null;
  try {
    const session = JSON.parse(raw) as Partial<AuthSession>;
    if (typeof session.token === "string" && session.token && session.user && typeof session.user === "object") {
      return session as AuthSession;
    }
    window.sessionStorage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    window.sessionStorage.removeItem(AUTH_STORAGE_KEY);
  }
  return null;
}

export function saveAuthSession(session: AuthSession, _remember: boolean) {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(AUTH_STORAGE_KEY);
  window.sessionStorage.removeItem(AUTH_STORAGE_KEY);
  window.sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
  window.dispatchEvent(new Event(AUTH_SESSION_CHANGE_EVENT));
}

export function clearAuthSession() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(AUTH_STORAGE_KEY);
  window.sessionStorage.removeItem(AUTH_STORAGE_KEY);
  window.dispatchEvent(new Event(AUTH_SESSION_CHANGE_EVENT));
}

export function getAuthHeaders(): Record<string, string> {
  const session = getAuthSession();
  return session?.token ? { Authorization: `Bearer ${session.token}` } : {};
}

export function getSessionRoleName(): string {
  const session = getAuthSession();
  const role = session?.user?.role_name;
  return typeof role === "string" ? role.trim().toLowerCase() : "";
}

export function isAdminRole(roleName = getSessionRoleName()) {
  return roleName === "admin" || roleName === "super admin" || roleName === "superadmin";
}

export function isRestrictedOperationalRole(roleName = getSessionRoleName()) {
  return roleName === "cashier" || roleName === "waiter";
}
