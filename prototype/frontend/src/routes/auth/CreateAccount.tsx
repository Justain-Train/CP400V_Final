// Create account (FR1). Self-registration always makes a customer account; the backend decides the role.
import { useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { Button } from "../../components/Button";
import { TextField } from "../../components/Field";
import { isApiError } from "../../lib/api";
import { homeFor, useAuth } from "../../lib/auth";
import { cn } from "../../lib/cn";
import { usePageTitle } from "../../lib/usePageTitle";
import { emailError, nameError, newPasswordError } from "./validate";

type Errors = { name?: string; email?: string; password?: string; form?: string };

export function CreateAccount() {
  usePageTitle("Create an account");
  const { user, createAccount } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const refs = {
    name: useRef<HTMLInputElement>(null),
    email: useRef<HTMLInputElement>(null),
    password: useRef<HTMLInputElement>(null),
  };

  if (user && !busy) return <Navigate to={homeFor(user.role)} replace />;

  const focusFirst = (e: Errors) => {
    const first = (["name", "email", "password"] as const).find((k) => e[k]);
    if (first) refs[first].current?.focus();
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    const next: Errors = {
      name: nameError(name) ?? undefined,
      email: emailError(email) ?? undefined,
      password: newPasswordError(password) ?? undefined,
    };
    setErrors(next);
    if (next.name || next.email || next.password) return focusFirst(next);
    setBusy(true);
    try {
      const u = await createAccount(name.trim(), email.trim(), password);
      navigate(homeFor(u.role), { replace: true });
    } catch (err) {
      setBusy(false);
      let e: Errors;
      if (isApiError(err) && err.status === 409) e = { email: "An account with this email already exists. Sign in instead." };
      else if (isApiError(err) && Object.keys(err.fieldErrors).length > 0)
        e = { name: err.fieldErrors.display_name, email: err.fieldErrors.email, password: err.fieldErrors.password };
      else e = { form: isApiError(err) ? err.message : "Something went wrong. Try again." };
      setErrors(e);
      focusFirst(e);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:gap-10">
      <section className="lg:col-span-7 lg:pt-6">
        <h1 className="max-w-[14ch] text-3xl font-normal md:text-display">Make an account and order dinner.</h1>
        <p className="mt-5 max-w-[46ch] text-lead text-grey-700">
          New accounts are customer accounts. Restaurant, courier and admin accounts are set up by Hatch.
        </p>
      </section>
      <section aria-labelledby="create-title" className="rounded-panel border border-hairline bg-surface p-6 sm:p-8 lg:col-span-5">
        <h2 id="create-title" className="text-2xl font-normal">
          Create an account
        </h2>
        <form noValidate onSubmit={submit} className="mt-6 flex flex-col gap-5">
          <TextField
            ref={refs.name}
            label="Your name"
            name="name"
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={errors.name}
            maxLength={100}
            required
          />
          <TextField
            ref={refs.email}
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
            ref={refs.password}
            label="Password"
            type="password"
            name="new-password"
            autoComplete="new-password"
            hint="At least 8 characters."
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={errors.password}
            maxLength={72}
            required
          />
          <p role="alert" className={cn("text-base text-danger", !errors.form && "sr-only")}>
            {errors.form ?? ""}
          </p>
          <Button type="submit" size="lg" busy={busy} busyLabel="Creating your account…" className="w-full">
            Create account
          </Button>
        </form>
        <p className="mt-6 text-base text-grey-700">
          Already have an account?{" "}
          <Link to="/sign-in" className="font-medium text-ink underline">
            Sign in
          </Link>
        </p>
      </section>
    </div>
  );
}
