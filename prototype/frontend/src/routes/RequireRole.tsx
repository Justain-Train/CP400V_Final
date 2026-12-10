// Route guard: signed-out visitors go to sign-in (and come back afterwards); a signed-in person who opens
// another role's screen is sent to their own home. The backend enforces the same rules (403) regardless.
import { Navigate, Outlet, useLocation } from "react-router";
import type { Role } from "../lib/api";
import { homeFor, useAuth } from "../lib/auth";

export function RequireRole({ roles }: { roles: Role[] }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) {
    return <Navigate to="/sign-in" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  if (!roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return <Outlet />;
}

/** "/" sends people to their home screen, or to sign-in */
export function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={user ? homeFor(user.role) : "/sign-in"} replace />;
}
