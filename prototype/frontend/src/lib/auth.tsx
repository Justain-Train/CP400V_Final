// Auth state for the whole app. Token in sessionStorage; a 401 anywhere signs the user out and returns them to
// sign-in with a note, keeping the page they were on so they come back to it.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { api, onUnauthorized, type Role, type Session, type User } from "./api";
import { clearSession, readSession, writeSession } from "./session";

interface AuthValue {
  user: User | null;
  /** True after a 401 or token expiry signed the user out; cleared by the next sign-in */
  sessionEnded: boolean;
  signIn: (email: string, password: string) => Promise<User>;
  createAccount: (displayName: string, email: string, password: string) => Promise<User>;
  signOut: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

/** Where each role lands after signing in */
export function homeFor(role: Role): string {
  switch (role) {
    case "customer":
      return "/restaurants";
    case "restaurant":
      return "/restaurant";
    case "courier":
      return "/courier";
    case "admin":
      return "/admin/orders";
  }
}

export const ROLE_LABEL: Record<Role, string> = {
  customer: "Customer",
  restaurant: "Restaurant",
  courier: "Courier",
  admin: "Admin",
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => readSession()?.user ?? null);
  const [sessionEnded, setSessionEnded] = useState(false);
  const navigate = useNavigate();

  const adopt = useCallback((s: Session) => {
    writeSession(s.access_token, s.user, s.expires_in);
    setSessionEnded(false);
    setUser(s.user);
    return s.user;
  }, []);

  const signIn = useCallback(
    async (email: string, password: string) => adopt(await api.login(email, password)),
    [adopt],
  );
  const createAccount = useCallback(
    async (displayName: string, email: string, password: string) =>
      adopt(await api.register(displayName, email, password)),
    [adopt],
  );
  const signOut = useCallback(() => {
    clearSession();
    sessionStorage.removeItem("hatch.cart");
    setUser(null);
    navigate("/sign-in", { replace: true });
  }, [navigate]);

  // Any 401 on an authenticated call: the token is gone or expired. RequireRole then sends the person to
  // sign-in, remembering the page they were on.
  useEffect(() => {
    onUnauthorized(() => {
      setSessionEnded(true);
      setUser(null);
    });
    return () => onUnauthorized(null);
  }, []);

  // On load, confirm a stored token still works (a 401 here goes through the handler above)
  useEffect(() => {
    if (!readSession()) return;
    const ctrl = new AbortController();
    api.me(ctrl.signal).catch(() => undefined);
    return () => ctrl.abort();
  }, []);

  // Sessions also end on their own when the token expires while the tab is open
  useEffect(() => {
    if (!user) return;
    const s = readSession();
    if (!s) {
      setUser(null);
      return;
    }
    const t = window.setTimeout(() => {
      clearSession();
      setSessionEnded(true);
      setUser(null);
    }, Math.max(0, s.expiresAt - Date.now()));
    return () => window.clearTimeout(t);
  }, [user]);

  const value = useMemo(
    () => ({ user, sessionEnded, signIn, createAccount, signOut }),
    [user, sessionEnded, signIn, createAccount, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

/** For screens behind RequireRole: the user is always present there */
export function useUser(): User {
  const { user } = useAuth();
  if (!user) throw new Error("useUser used outside a signed-in route");
  return user;
}
