// Sign-in (FR1). Email and password with errors tied to their fields, a link to create an account, and a
// separate Demo sign-in panel (PRD 5 Frontend): one button per role calling the normal POST /auth/login with the
// seeded demo accounts. The panel is not rendered at all when the build has VITE_DEMO_MODE=false.
import { useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { Button } from "../../components/Button";
import { TextField } from "../../components/Field";
import { StatusPath } from "../../components/StatusPath";
import { isApiError, type User } from "../../lib/api";
import { homeFor, useAuth } from "../../lib/auth";
import { cn } from "../../lib/cn";
import { DEMO_ACCOUNTS, DEMO_MODE, DEMO_PASSWORD } from "../../lib/demo";
import { usePageTitle } from "../../lib/usePageTitle";
import { emailError } from "./validate";

interface LocationState {
  from?: string;
}

export function SignIn() {
  usePageTitle("Sign in");
  const { user, signIn, sessionEnded } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state ?? {}) as LocationState;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  // True while a demo button is signing in, so this screen doesn't redirect before goHome runs
  const [handoff, setHandoff] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const goHome = (u: User) => {
    const from = state.from && state.from.startsWith("/") && !state.from.startsWith("//") ? state.from : null;
    navigate(from ?? homeFor(u.role), { replace: true });
  };

  if (user && !busy && !handoff) return <Navigate to={homeFor(user.role)} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next = {
      email: emailError(email) ?? undefined,
      password: password ? undefined : "Enter your password.",
    };
    setErrors(next);
    if (next.email) return emailRef.current?.focus();
    if (next.password) return passwordRef.current?.focus();
    setBusy(true);
    try {
      goHome(await signIn(email.trim(), password));
    } catch (err) {
      setBusy(false);
      if (isApiError(err) && err.status === 401) {
        setErrors({ password: "Email or password is incorrect. Check both and try again." });
        passwordRef.current?.focus();
      } else if (isApiError(err) && err.fieldErrors.email) {
        setErrors({ email: err.fieldErrors.email });
        emailRef.current?.focus();
      } else {
        setErrors({ form: isApiError(err) ? err.message : "Something went wrong. Try again." });
      }
    }
  };

  return (
    <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:gap-10">
      <section className="lg:col-span-7 lg:pt-6" aria-labelledby="signin-title">
        <h1 id="signin-title" className="max-w-[14ch] text-3xl font-normal md:text-display">
          Dinner, from placed to delivered.
        </h1>
        <p className="mt-5 max-w-[46ch] text-lead text-grey-700">
          Order from Toronto restaurants and watch your order move: the kitchen accepts it, cooks it, and a courier
          brings it to your door.
        </p>
        <StatusPath status="preparing" events={[]} illustrative className="mt-10 hidden lg:block" />
      </section>

      <div className="flex flex-col gap-6 lg:col-span-5">
        <section aria-labelledby="signin-form-title" className="rounded-panel border border-hairline bg-surface p-6 sm:p-8">
          <h2 id="signin-form-title" className="text-2xl font-normal">
            Sign in
          </h2>
          {sessionEnded && (
            <p role="status" className="mt-4 rounded-field bg-grey-100 px-4 py-3 text-base text-ink">
              Your session ended. Sign in again to carry on.
            </p>
          )}
          <form noValidate onSubmit={submit} className="mt-6 flex flex-col gap-5">
            <TextField
              ref={emailRef}
              label="Email"
              type="email"
              name="email"
              autoComplete="email"
              inputMode="email"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={errors.email}
              maxLength={254}
              required
            />
            <TextField
              ref={passwordRef}
              label="Password"
              type="password"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={errors.password}
              maxLength={72}
              required
            />
            <p role="alert" className={cn("text-base text-danger", !errors.form && "sr-only")}>
              {errors.form ?? ""}
            </p>
            <Button type="submit" size="lg" busy={busy} busyLabel="Signing in…" className="w-full">
              Sign in
            </Button>
          </form>
          <p className="mt-6 text-base text-grey-700">
            New to Hatch?{" "}
            <Link to="/create-account" className="font-medium text-ink underline">
              Create an account
            </Link>
          </p>
        </section>

        {DEMO_MODE && DEMO_ACCOUNTS.length > 0 && <DemoSignIn onSignedIn={goHome} onPending={setHandoff} disabled={busy} />}
      </div>
    </div>
  );
}

function DemoSignIn({
  onSignedIn,
  onPending,
  disabled,
}: {
  onSignedIn: (u: User) => void;
  onPending: (pending: boolean) => void;
  disabled: boolean;
}) {
  const { signIn } = useAuth();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ready = DEMO_PASSWORD.length > 0;

  const go = async (email: string) => {
    setPending(email);
    setError(null);
    onPending(true);
    try {
      onSignedIn(await signIn(email, DEMO_PASSWORD));
    } catch (err) {
      setPending(null);
      onPending(false);
      setError(
        isApiError(err) && err.status === 401
          ? "The demo account didn't accept the demo password. Check DEMO_PASSWORD in prototype/.env matches the one the backend started with."
          : isApiError(err)
            ? err.message
            : "Something went wrong. Try again.",
      );
    }
  };

  return (
    <section aria-labelledby="demo-title" className="rounded-panel border border-dashed border-grey-400 p-6 sm:p-8">
      <h2 id="demo-title" className="text-lead font-semibold">
        Demo sign-in
      </h2>
      <p className="mt-2 text-sm text-grey-600">
        For the course demo only. Each button signs in to a seeded demo account with the shared demo password, through
        the same sign-in as the form.
      </p>
      {!ready && (
        <p className="mt-4 text-sm text-danger">This build has no demo password, so the demo buttons are turned off.</p>
      )}
      <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {DEMO_ACCOUNTS.map((a) => (
          <li key={a.email}>
            <button
              type="button"
              onClick={() => void go(a.email)}
              disabled={!ready || disabled || pending !== null}
              aria-busy={pending === a.email || undefined}
              className={
                "flex min-h-16 w-full flex-col items-start justify-center rounded-card border border-ink px-4 py-2 text-left " +
                "transition-[scale,background-color] duration-100 ease-enter hover:bg-grey-200 active:scale-[0.97] motion-reduce:active:scale-100 " +
                "disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent disabled:active:scale-100"
              }
            >
              <span className="text-base font-medium text-ink">
                {pending === a.email ? "Signing in…" : `Sign in as ${a.label}`}
              </span>
              <span className="font-mono text-sm text-grey-600">{a.email}</span>
            </button>
          </li>
        ))}
      </ul>
      <p role="alert" className={cn("mt-4 text-sm text-danger", !error && "sr-only")}>
        {error ?? ""}
      </p>
    </section>
  );
}
