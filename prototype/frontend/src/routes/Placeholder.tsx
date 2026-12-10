// Temporary body for screens that phase B2 builds. Delete the import from a screen once it is real.
import type { ReactNode } from "react";
import { EmptyState } from "../components/EmptyState";
import { PageHeader } from "../components/PageHeader";
import { usePageTitle } from "../lib/usePageTitle";

export function ScreenPlaceholder({ title, lead, children }: { title: string; lead?: ReactNode; children?: ReactNode }) {
  usePageTitle(title);
  return (
    <div className="flex flex-col gap-10">
      <PageHeader title={title} lead={lead} />
      <EmptyState title="This screen is on its way">{children}</EmptyState>
    </div>
  );
}
