/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "true" for the local prototype build; anything else removes the Demo sign-in panel */
  readonly VITE_DEMO_MODE?: string;
  /** Intentionally public, demo-only password of the seeded demo accounts (not a secret) */
  readonly VITE_DEMO_PASSWORD?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
