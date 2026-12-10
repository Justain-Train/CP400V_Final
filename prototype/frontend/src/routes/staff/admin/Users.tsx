// Admin: all users (FR8, read-only). Role filter lives in ?role= and filters on the client (the API returns all).
import { useSearchParams } from "react-router";
import { Button } from "../../../components/Button";
import { EmptyState } from "../../../components/EmptyState";
import { PageHeader } from "../../../components/PageHeader";
import { api, type Role } from "../../../lib/api";
import { ROLE_LABEL } from "../../../lib/auth";
import { cn } from "../../../lib/cn";
import { formatDateTime, plural } from "../../../lib/format";
import { usePolling } from "../../../lib/polling";
import { usePageTitle } from "../../../lib/usePageTitle";
import { ListSkeleton, LoadFailed, RefreshNote } from "../components/parts";
import { FilterSelect, TableScroller, stickyCell, td, th } from "../components/table";

const ROLES: Role[] = ["customer", "restaurant", "courier", "admin"];
type Filter = Role | "all";
const OPTIONS: { value: Filter; label: string }[] = [
  { value: "all", label: "All roles" },
  ...ROLES.map((r) => ({ value: r as Filter, label: ROLE_LABEL[r] })),
];

// Users change rarely; refresh every 30 seconds rather than every 5
const USERS_POLL_MS = 30_000;

export function AdminUsers() {
  usePageTitle("All users");
  const [params, setParams] = useSearchParams();
  const raw = params.get("role");
  const role = raw && (ROLES as string[]).includes(raw) ? (raw as Role) : null;
  const { data, error, loading, refresh } = usePolling((signal) => api.adminUsers(signal), [], {
    intervalMs: USERS_POLL_MS,
  });

  const setRole = (v: Filter) => {
    const next = new URLSearchParams(params);
    if (v === "all") next.delete("role");
    else next.set("role", v);
    setParams(next, { replace: true });
  };

  const rows = (data ?? []).filter((u) => !role || u.role === role);
  const roleName = role ? ROLE_LABEL[role].toLowerCase() : null;

  const summary = `${role ? plural(rows.length, `${roleName} account`) : `All ${plural(rows.length, "user")}`}, in sign-up order`;

  let body;
  if (loading && !data) {
    body = <ListSkeleton label="Loading users" rows={6} />;
  } else if (!data) {
    body = <LoadFailed what="users" onRetry={() => void refresh()} />;
  } else if (rows.length === 0) {
    body = (
      <EmptyState
        title={role ? `No ${roleName} accounts` : "No users yet"}
        action={role ? <Button variant="secondary" onClick={() => setRole("all")}>Show all users</Button> : undefined}
      >
        {role ? "Try another role, or show everyone." : "Accounts show up here once people sign up."}
      </EmptyState>
    );
  } else {
    body = (
      <TableScroller captionId="users-caption" summary={summary}>
        <table className="w-full min-w-[52rem] border-collapse">
          <caption id="users-caption" className="sr-only">
            {summary}
          </caption>
          <thead>
            <tr>
              <th scope="col" className={cn(th, stickyCell, "shadow-[1px_0_0_var(--color-hairline)]")}>Name</th>
              <th scope="col" className={th}>Email</th>
              <th scope="col" className={th}>Role</th>
              <th scope="col" className={th}>Restaurant</th>
              <th scope="col" className={th}>Joined</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.id}>
                <th
                  scope="row"
                  className={cn(td, stickyCell, "max-w-[14rem] text-left font-medium break-words shadow-[1px_0_0_var(--color-hairline)]")}
                >
                  {u.display_name}
                </th>
                <td className={cn(td, "max-w-[20rem] break-all")}>{u.email}</td>
                <td className={td}>
                  <span className="inline-flex min-h-8 items-center rounded-lg border border-grey-400 px-2.5 text-sm font-medium whitespace-nowrap">
                    {ROLE_LABEL[u.role]}
                  </span>
                </td>
                <td className={cn(td, "max-w-[16rem] break-words")}>
                  {u.restaurant_name ?? <span className="text-grey-600">None</span>}
                </td>
                <td className={cn(td, "whitespace-nowrap")}>
                  <time dateTime={u.created_at} className="font-mono text-sm">
                    {formatDateTime(u.created_at)}
                  </time>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroller>
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-16">
      <PageHeader
        title="All users"
        lead="Every account on Hatch, read-only."
        actions={<FilterSelect label="Role" value={role ?? "all"} options={OPTIONS} onChange={setRole} />}
      />
      <RefreshNote error={error} hasData={Boolean(data)} />
      {body}
    </div>
  );
}
