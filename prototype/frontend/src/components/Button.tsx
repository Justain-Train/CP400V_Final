// Buttons. One primary (black pill) per screen. Secondary is an outlined pill. Destructive (Reject, Cancel)
// is outlined in red and must be placed apart from the primary action, never beside it (BRIEF 6).
// Every size is at least 44px tall. Press feedback: scale 0.97 in 100ms; removed under reduced motion.
import type { ComponentProps, ReactNode } from "react";
import { Link, type LinkProps } from "react-router";
import { cn } from "../lib/cn";

export type ButtonVariant = "primary" | "secondary" | "destructive" | "quiet";
export type ButtonSize = "md" | "lg";

const base =
  "relative inline-flex select-none items-center justify-center gap-2 rounded-pill font-medium whitespace-nowrap no-underline " +
  "transition-[scale,background-color,border-color,color] duration-100 ease-enter " +
  "active:scale-[0.97] motion-reduce:active:scale-100 " +
  "disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100 " +
  "aria-disabled:cursor-not-allowed aria-disabled:opacity-45 aria-disabled:active:scale-100";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-ink text-white hover:bg-grey-700 disabled:hover:bg-ink",
  secondary: "border border-ink bg-transparent text-ink hover:bg-grey-200 disabled:hover:bg-transparent",
  destructive: "border border-danger bg-transparent text-danger hover:bg-danger-tint disabled:hover:bg-transparent",
  quiet: "bg-transparent text-ink hover:bg-grey-200",
};

const sizes: Record<ButtonSize, string> = {
  md: "min-h-11 min-w-11 px-5 text-base",
  lg: "min-h-13 min-w-13 px-7 text-lead",
};

export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string): string {
  return cn(base, variants[variant], sizes[size], className);
}

/** Keeps the button's width fixed while its label swaps to the busy label (no layout shift). */
function Label({ children, busy, busyLabel }: { children: ReactNode; busy?: boolean; busyLabel?: ReactNode }) {
  if (!busyLabel) return <>{children}</>;
  return (
    <span className="grid">
      <span className={cn("col-start-1 row-start-1 inline-flex items-center justify-center gap-2", busy && "invisible")}>
        {children}
      </span>
      <span
        className={cn("col-start-1 row-start-1 inline-flex items-center justify-center", !busy && "invisible")}
        aria-hidden={!busy}
      >
        {busyLabel}
      </span>
    </span>
  );
}

export interface ButtonProps extends ComponentProps<"button"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** While true the button is disabled and shows busyLabel (e.g. "Signing in…") */
  busy?: boolean;
  busyLabel?: ReactNode;
}

export function Button({
  variant = "primary",
  size = "md",
  busy = false,
  busyLabel,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClass(variant, size, className)}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      <Label busy={busy} busyLabel={busyLabel}>
        {children}
      </Label>
    </button>
  );
}

export interface ButtonLinkProps extends LinkProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

/** A link that looks like a button (navigation, e.g. "Go to checkout") */
export function ButtonLink({ variant = "primary", size = "md", className, ...rest }: ButtonLinkProps) {
  return <Link className={buttonClass(variant, size, typeof className === "string" ? className : undefined)} {...rest} />;
}
