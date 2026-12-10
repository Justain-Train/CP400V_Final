// One-click demo sign-in (PRD 5 Frontend). The demo password is a public, demo-only value for the seeded
// demo accounts, built in from .env when VITE_DEMO_MODE=true. With VITE_DEMO_MODE=false the comparison below
// is constant-folded by Vite, so the panel and the password are left out of the bundle entirely.
// The buttons call the normal POST /api/auth/login; there is no backdoor endpoint.
export const DEMO_MODE: boolean = import.meta.env.VITE_DEMO_MODE === "true";

export const DEMO_PASSWORD: string = DEMO_MODE ? (import.meta.env.VITE_DEMO_PASSWORD ?? "") : "";

export type DemoRole = "customer" | "restaurant" | "courier" | "admin";

// Emails match backend/app/bootstrap.py; keep them stable (tests use them).
export const DEMO_ACCOUNTS: ReadonlyArray<{ role: DemoRole; label: string; email: string }> = DEMO_MODE
  ? [
      { role: "customer", label: "Customer", email: "customer@hatch.test" },
      { role: "restaurant", label: "Restaurant (Spadina Noodle Bar)", email: "spadina@hatch.test" },
      { role: "courier", label: "Courier", email: "courier@hatch.test" },
      { role: "admin", label: "Admin", email: "admin@hatch.test" },
    ]
  : [];
