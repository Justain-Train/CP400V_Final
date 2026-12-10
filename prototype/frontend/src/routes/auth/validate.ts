// Client-side checks that match the backend's rules (schemas.py), so most mistakes are caught before a request.
const EMAIL_RE = /^[^@\s]{1,64}@[^@\s]{1,189}\.[^@\s]{1,63}$/;

export function emailError(email: string): string | null {
  const v = email.trim();
  if (!v) return "Enter your email address.";
  if (v.length > 254 || !EMAIL_RE.test(v)) return "Enter an email address like name@example.com.";
  return null;
}

export function newPasswordError(password: string): string | null {
  if (password.length < 8) return "Use at least 8 characters.";
  if (new TextEncoder().encode(password).length > 72) return "Use at most 72 bytes (about 72 letters).";
  return null;
}

export function nameError(name: string): string | null {
  const v = name.trim();
  if (!v) return "Enter your name.";
  if (v.length > 100) return "Use at most 100 characters.";
  return null;
}
