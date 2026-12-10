// Toasts: short confirmations ("Order placed") and failures that are not tied to a field. Two live regions are
// always in the DOM (polite for info, assertive for errors) so screen readers announce every message.
// Motion: enter 200ms fade + 8px rise (@starting-style), exit 150ms; reduced motion keeps only the fade.
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "../lib/cn";
import { IconAlert, IconCheck, IconX } from "./icons";

export type ToastTone = "info" | "success" | "error";

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  leaving: boolean;
}

interface ToastValue {
  /** Shows a message for about 5 seconds (errors 8). Returns its id. */
  toast: (message: string, opts?: { tone?: ToastTone }) => number;
  dismiss: (id: number) => void;
}

const ToastContext = createContext<ToastValue | null>(null);
const EXIT_MS = 150;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setItems((xs) => xs.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    window.setTimeout(() => setItems((xs) => xs.filter((t) => t.id !== id)), EXIT_MS);
  }, []);

  const toast = useCallback<ToastValue["toast"]>(
    (message, opts) => {
      const id = nextId.current++;
      const tone = opts?.tone ?? "info";
      setItems((xs) => [...xs.slice(-2), { id, message, tone, leaving: false }]);
      window.setTimeout(() => dismiss(id), tone === "error" ? 8000 : 5000);
      return id;
    },
    [dismiss],
  );

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);
  const polite = items.filter((t) => t.tone !== "error");
  const assertive = items.filter((t) => t.tone === "error");

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 px-4 pb-6">
        <div role="status" aria-live="polite" className="flex flex-col items-center gap-2">
          {polite.map((t) => (
            <ToastView key={t.id} item={t} onDismiss={dismiss} />
          ))}
        </div>
        <div role="alert" aria-live="assertive" className="flex flex-col items-center gap-2">
          {assertive.map((t) => (
            <ToastView key={t.id} item={t} onDismiss={dismiss} />
          ))}
        </div>
      </div>
    </ToastContext.Provider>
  );
}

function ToastView({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  const Icon = item.tone === "error" ? IconAlert : item.tone === "success" ? IconCheck : null;
  return (
    <div
      className={cn(
        "pointer-events-auto flex min-h-12 max-w-[min(32rem,calc(100vw-2rem))] items-center gap-3 rounded-pill bg-ink py-1 pr-1 pl-5 text-base text-white shadow-lift",
        "transition-[opacity,translate] duration-200 ease-enter starting:translate-y-2 starting:opacity-0",
        "motion-reduce:starting:translate-y-0",
        "data-leaving:pointer-events-none data-leaving:translate-y-2 data-leaving:opacity-0 data-leaving:duration-150 motion-reduce:data-leaving:translate-y-0",
      )}
      data-leaving={item.leaving || undefined}
    >
      {Icon && <Icon className={item.tone === "error" ? "text-capsule-pink" : "text-capsule-lime"} />}
      <span className="flex-1 py-2">{item.message}</span>
      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-pill text-white transition-[background-color] duration-100 hover:bg-grey-700 focus-visible:outline-white"
      >
        <IconX />
        <span className="sr-only">Dismiss</span>
      </button>
    </div>
  );
}

export function useToast(): ToastValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
}
