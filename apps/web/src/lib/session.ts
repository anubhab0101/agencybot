export interface SessionUser {
  id: string;
  email: string;
  name?: string | null;
  role: 'SUPERADMIN' | 'AGENCY_ADMIN' | 'BUSINESS_OWNER' | 'AGENT' | string;
  businessId?: string | null;
}

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
}

export interface AppSession {
  user: SessionUser;
  tokens: SessionTokens;
}

const SESSION_KEY = 'agencybot.session.v1';

export function readSession(): AppSession | null {
  if (typeof window === 'undefined') return null;

  try {
    const value = sessionStorage.getItem(SESSION_KEY);
    if (!value) return null;
    const session = JSON.parse(value) as AppSession;
    if (!session?.user?.id || !session.tokens?.accessToken || !session.tokens?.refreshToken) {
      sessionStorage.removeItem(SESSION_KEY);
      return null;
    }
    return session;
  } catch {
    sessionStorage.removeItem(SESSION_KEY);
    return null;
  }
}

function notifySessionChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('agencybot:session-changed'));
  }
}

export function saveSession(session: AppSession): void {
  if (typeof window === 'undefined') return;
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  notifySessionChange();
}

export function updateSessionTokens(tokens: SessionTokens): boolean {
  const current = readSession();
  if (!current) return false;
  saveSession({ ...current, tokens });
  return true;
}

export function getAccessToken(): string | null {
  return readSession()?.tokens.accessToken ?? null;
}

export function getRefreshToken(): string | null {
  return readSession()?.tokens.refreshToken ?? null;
}

export function clearSession(): void {
  if (typeof window === 'undefined') return;
  sessionStorage.removeItem(SESSION_KEY);
  notifySessionChange();
}
