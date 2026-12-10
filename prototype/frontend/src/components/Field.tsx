// Form fields with the label above, an optional hint, and an error tied to the input through
// aria-describedby and aria-invalid. Each error is announced politely when it appears.
import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "../lib/cn";
import { IconAlert } from "./icons";

export function FieldError({ id, message }: { id: string; message?: string | null }) {
  return (
    <p id={id} aria-live="polite" className="text-sm text-danger">
      {message ? (
        <span className="mt-2 flex items-start gap-1.5">
          <IconAlert size={18} className="mt-px shrink-0" />
          <span>{message}</span>
        </span>
      ) : null}
    </p>
  );
}

const control =
  "block w-full rounded-field border border-grey-400 bg-surface px-4 text-base text-ink placeholder:text-grey-500 " +
  "transition-[border-color] duration-200 ease-enter hover:border-grey-600 " +
  "aria-invalid:border-danger disabled:cursor-not-allowed disabled:bg-grey-100";

interface FieldShellProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  className?: string;
  children: (ids: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode;
}

function FieldShell({ label, hint, error, className, children }: FieldShellProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errId = `${id}-error`;
  const describedBy = [hint ? hintId : null, errId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-2 block text-sm font-medium text-ink">
        {label}
      </label>
      {children({ id, describedBy, invalid: Boolean(error) })}
      {hint && (
        <p id={hintId} className="mt-2 text-sm text-grey-600">
          {hint}
        </p>
      )}
      <FieldError id={errId} message={error} />
    </div>
  );
}

export interface TextFieldProps extends Omit<ComponentProps<"input">, "id"> {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  /** Classes for the wrapper */
  className?: string;
}

export function TextField({ label, hint, error, className, ...input }: TextFieldProps) {
  return (
    <FieldShell label={label} hint={hint} error={error} className={className}>
      {({ id, describedBy, invalid }) => (
        <input id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={cn(control, "min-h-12")} {...input} />
      )}
    </FieldShell>
  );
}

export interface TextAreaProps extends Omit<ComponentProps<"textarea">, "id"> {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  className?: string;
}

export function TextArea({ label, hint, error, className, rows = 3, ...input }: TextAreaProps) {
  return (
    <FieldShell label={label} hint={hint} error={error} className={className}>
      {({ id, describedBy, invalid }) => (
        <textarea
          id={id}
          rows={rows}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          className={cn(control, "min-h-24 resize-y py-3")}
          {...input}
        />
      )}
    </FieldShell>
  );
}
