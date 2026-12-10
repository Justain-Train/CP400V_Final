// Empty and error states that say what is going on and what to do next.
import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import { Capsule } from "./Capsule";
import { IconAlert } from "./icons";

export interface EmptyStateProps {
  title: string;
  children?: ReactNode;
  /** One action, usually a Button or ButtonLink */
  action?: ReactNode;
  className?: string;
  /** Heading level inside the page (default h2) */
  as?: "h2" | "h3";
}

export function EmptyState({ title, children, action, className, as: H = "h2" }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-start gap-4 rounded-panel border border-hairline bg-surface p-8 md:p-10", className)}>
      <Capsule size="md" tone="empty" />
      <H className="text-xl font-medium">{title}</H>
      {children && <div className="max-w-[60ch] text-base text-grey-600">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export interface ErrorStateProps {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}

/** For failed loads (role="alert") and the 403 page */
export function ErrorState({ title, children, action, className }: ErrorStateProps) {
  return (
    <div role="alert" className={cn("flex flex-col items-start gap-4 rounded-panel border border-hairline bg-surface p-8 md:p-10", className)}>
      <span className="text-danger">
        <IconAlert size={28} />
      </span>
      <h2 className="text-xl font-medium">{title}</h2>
      {children && <div className="max-w-[60ch] text-base text-grey-600">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
