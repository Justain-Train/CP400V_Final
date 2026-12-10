// A confirmation for actions that throw something away (replacing the cart, cancelling an order). Native
// <dialog> opened with showModal(): focus moves inside and is trapped, Esc and the backdrop dismiss, and focus
// returns to the trigger on close. Enter: 200ms fade and 0.97 scale; reduced motion keeps only the fade.
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button, type ButtonVariant } from "../../../components/Button";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** "destructive" for Cancel order; "primary" when the confirm is the expected next step */
  confirmVariant?: ButtonVariant;
  busy?: boolean;
  busyLabel?: string;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = "Keep it",
  confirmVariant = "primary",
  busy,
  busyLabel,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const bodyId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={children ? bodyId : undefined}
      onClose={onClose}
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      onClick={(e) => {
        // A click on the backdrop lands on the <dialog> element itself
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      className={
        "m-auto w-[min(32rem,calc(100vw-2rem))] rounded-panel border border-hairline bg-surface p-0 text-ink shadow-lift " +
        "backdrop:bg-ink/40 transition-[opacity,scale] duration-200 ease-enter " +
        "starting:open:scale-[0.97] starting:open:opacity-0 motion-reduce:starting:open:scale-100"
      }
    >
      <div className="flex flex-col gap-4 p-6 md:p-8">
        <h2 id={titleId} className="text-xl font-medium">
          {title}
        </h2>
        {children && (
          <div id={bodyId} className="text-base text-grey-700">
            {children}
          </div>
        )}
        <div className="mt-2 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy} autoFocus>
            {cancelLabel}
          </Button>
          <Button variant={confirmVariant} onClick={onConfirm} busy={busy} busyLabel={busyLabel}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
