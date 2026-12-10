// Dev-only component gallery (npm run dev, then /__gallery). Not routed in production builds.
import { useState } from "react";
import { Button, ButtonLink } from "../../components/Button";
import { Capsule } from "../../components/Capsule";
import { EmptyState, ErrorState } from "../../components/EmptyState";
import { TextField } from "../../components/Field";
import { PageHeader } from "../../components/PageHeader";
import { RestaurantCard } from "../../components/RestaurantCard";
import { RestaurantCardSkeleton, RowSkeleton } from "../../components/Skeleton";
import { StatusLabel } from "../../components/StatusLabel";
import { StatusPath } from "../../components/StatusPath";
import { useToast } from "../../components/Toast";
import type { OrderEvent, OrderStatus } from "../../lib/api";
import { PATH_STOPS } from "../../lib/status";

const t0 = Date.parse("2026-12-10T23:31:00Z");
const actor = { id: 1, role: "restaurant" as const, display_name: "Spadina Noodle Bar" };
const eventsUpTo = (n: number): OrderEvent[] =>
  PATH_STOPS.slice(0, n + 1).map((s, i) => ({
    from_status: i ? PATH_STOPS[i - 1] : null,
    to_status: s,
    created_at: new Date(t0 + i * 3 * 60000).toISOString(),
    actor,
  }));

export function Gallery() {
  const [step, setStep] = useState(2);
  const { toast } = useToast();
  const all: OrderStatus[] = [...PATH_STOPS, "rejected", "cancelled"];
  return (
    <div className="flex flex-col gap-16 py-10">
      <PageHeader size="display" title="Your noodles are being prepared." lead="Spadina Noodle Bar · 2 items · arrives 7:05–7:15 pm" />
      <section className="flex flex-col gap-4">
        <StatusPath status={PATH_STOPS[step]} events={eventsUpTo(step)} />
        <div className="flex gap-3">
          <Button variant="secondary" onClick={() => setStep((s) => Math.max(0, s - 1))}>Back a stop</Button>
          <Button onClick={() => setStep((s) => Math.min(5, s + 1))}>Next stop</Button>
        </div>
      </section>
      <StatusPath
        status="rejected"
        viewerRole="customer"
        events={[...eventsUpTo(0), { from_status: "placed", to_status: "rejected", created_at: new Date(t0 + 120000).toISOString(), actor }]}
      />
      <div className="flex flex-wrap items-center gap-6">
        {(["xs", "sm", "md", "lg", "xl"] as const).map((s) => <Capsule key={s} size={s} />)}
        <Capsule size="lg" tone="stopped" />
        <Capsule size="md" tone="empty" />
      </div>
      <div className="flex flex-wrap gap-3">{all.map((s) => <StatusLabel key={s} status={s} />)}</div>
      <div className="flex flex-wrap items-center gap-3">
        <Button>Accept order</Button>
        <Button variant="secondary">View menu</Button>
        <Button busy busyLabel="Placing…">Place order</Button>
        <ButtonLink to="/__gallery" variant="secondary" size="lg">Large link</ButtonLink>
        <span className="w-12" />
        <Button variant="destructive">Reject</Button>
        <Button variant="quiet" onClick={() => toast("Order placed", { tone: "success" })}>Toast</Button>
        <Button variant="quiet" onClick={() => toast("Couldn't reach Hatch. Try again.", { tone: "error" })}>Error toast</Button>
      </div>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        <RestaurantCard restaurant={{ id: 1, name: "Spadina Noodle Bar", cuisine: "Noodles", address: "", eta_min_minutes: 25, eta_max_minutes: 35, delivery_fee_cents: 299, accent_colour: "#E8553D", image_path: "/images/restaurants/spadina-noodle-bar.jpg", image_alt: "Bowls of noodle soup topped with chili oil, cilantro and scallions" }} />
        <RestaurantCard restaurant={{ id: 2, name: "Danforth Souvlaki House and Late-Night Grill Extraordinaire", cuisine: "Greek and Mediterranean", address: "", eta_min_minutes: 20, eta_max_minutes: 30, delivery_fee_cents: 1249, accent_colour: "#1E9E6A", image_path: "/images/restaurants/missing.jpg", image_alt: "A photo that fails to load (fallback check)" }} />
        <RestaurantCardSkeleton />
      </div>
      <div><RowSkeleton /><RowSkeleton /></div>
      <div className="grid gap-6 md:grid-cols-2">
        <EmptyState title="Nothing to deliver right now" action={<Button variant="secondary">Refresh</Button>}>New orders appear here as soon as a restaurant accepts one.</EmptyState>
        <ErrorState title="This order belongs to someone else">You can only see your own orders.</ErrorState>
      </div>
      <TextField label="Delivery address" error="Enter where we should bring your order." hint="Street, unit and buzzer." />
    </div>
  );
}
