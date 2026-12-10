import { ButtonLink } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { PageHeader } from "../components/PageHeader";
import { usePageTitle } from "../lib/usePageTitle";

export function NotFound() {
  usePageTitle("Page not found");
  return (
    <div className="flex flex-col gap-10">
      <PageHeader title="There's nothing at this address." />
      <EmptyState title="Page not found" action={<ButtonLink to="/">Go to Hatch</ButtonLink>}>
        The link may be old or mistyped.
      </EmptyState>
    </div>
  );
}
