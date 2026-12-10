// The signed-in session lives in sessionStorage (PRD 5 Frontend): it ends when the tab closes and is never
// shared with other tabs. Only the token, its expiry and the public user fields are stored.
import type { User } from "./api";

const KEY = "hatch.session";

export interface StoredSession {
  token: string;
  user: User;
  /** Epoch milliseconds */
  expiresAt: number;
}

export function readSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as StoredSession;
    if (!s.token || !s.user || typeof s.expiresAt !== "number" || s.expiresAt <= Date.now()) {
      sessionStorage.removeItem(KEY);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

export function writeSession(token: string, user: User, expiresInSeconds: number): StoredSession {
  const s: StoredSession = { token, user, expiresAt: Date.now() + expiresInSeconds * 1000 };
  sessionStorage.setItem(KEY, JSON.stringify(s));
  return s;
}

export function clearSession(): void {
  sessionStorage.removeItem(KEY);
}
