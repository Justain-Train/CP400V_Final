// Page heading block: large light headline with a small quiet line under it, optional actions on the right.
import type { ReactNode } from "react";
import { cn } from "../lib/cn";

export interface PageHeaderProps {
  title: ReactNode;
  lead?: ReactNode;
  /** Right-aligned on wide screens, below on phones */
  actions?: ReactNode;
  /** "display" is for the tracking headline (64px); "page" (44px) for everything else */
  size?: "page" | "display";
  className?: string;
}

export function PageHeader({ title, lead, actions, size = "page", className }: PageHeaderProps) {
  return (
    <header className={cn("flex flex-col gap-6 md:flex-row md:items-end md:justify-between", className)}>
      <div className="min-w-0">
        <h1
          className={cn(
            "max-w-[22ch] font-normal text-ink",
            size === "display" ? "text-3xl md:text-display" : "text-2xl md:text-3xl",
          )}
        >
          {title}
        </h1>
        {lead && <div className="mt-3 max-w-[65ch] text-lead text-grey-700">{lead}</div>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-3">{actions}</div>}
    </header>
  );
}
