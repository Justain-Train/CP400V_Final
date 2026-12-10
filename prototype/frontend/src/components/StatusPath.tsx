// The order's path: six stops on one hairline, the capsule sitting at the current stop (BRIEF 3).
// Signature moment: when the status really changes, the capsule slides to the next stop (300ms, ease-in-out
// cubic-bezier(0.65,0,0.45,1)) via a CSS transform transition, so it is interruptible and only moves when the
// value changes; a silent poll with the same status moves nothing. Under prefers-reduced-motion it jumps.
// The words and timestamps carry the meaning; the capsule and line are decorative.
//
// Laptop and up: a curved path across the page with six columns under a rule.
// Phone: a vertical list with the capsule travelling down a rail.
import type { OrderEvent, OrderStatus, Role } from "../lib/api";
import { cn } from "../lib/cn";
import { formatTime } from "../lib/format";
import { PATH_STOPS, STATUS_LABEL, isStopped, reachedAt, stopIndex, stoppedReason } from "../lib/status";
import { Capsule } from "./Capsule";
import { IconCheck, IconCircle, IconDot, IconX } from "./icons";

// Path geometry in a 1000 x 200 viewBox
const W = 1000;
const H = 200;
const curveY = (t: number) => 100 + 55 * Math.sin(Math.PI * (1.6 * t + 0.55)) - 20 * (t - 0.5);
const SAMPLES = 160;
const points = Array.from({ length: SAMPLES + 1 }, (_, i) => {
  const t = i / SAMPLES;
  return { x: t * W, y: curveY(t) };
});
const PATH_D = points.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
// Cumulative arc length, for the drawn-progress fraction at each stop
const cumulative = points.reduce<number[]>((acc, p, i) => {
  acc.push(i === 0 ? 0 : acc[i - 1] + Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y));
  return acc;
}, []);
const TOTAL = cumulative[cumulative.length - 1];
const STOP_T = PATH_STOPS.map((_, i) => (i + 0.5) / PATH_STOPS.length);
const STOP_POINTS = STOP_T.map((t) => ({ x: t * W, y: curveY(t) }));
const STOP_FRACTION = STOP_T.map((t) => cumulative[Math.round(t * SAMPLES)] / TOTAL);

const ROW_REM = 3.5; // phone rows are 56px tall

export interface StatusPathProps {
  status: OrderStatus;
  events: OrderEvent[];
  /** Words the reason for a stopped order from this person's point of view ("Cancelled by you") */
  viewerRole?: Role;
  /** Decorative use (sign-in screen): hidden from assistive tech, no timestamps */
  illustrative?: boolean;
  className?: string;
}

type StopState = "done" | "current" | "todo" | "skipped";

export function StatusPath({ status, events, viewerRole, illustrative = false, className }: StatusPathProps) {
  const stopped = isStopped(status);
  const current = stopIndex(status);
  const times = reachedAt(events);
  const reason = stoppedReason(status, events, viewerRole);
  const stoppedAt = stopped ? times[status] : undefined;

  const stateOf = (i: number): StopState => {
    if (stopped) return i === 0 ? "done" : "skipped";
    if (i < current) return "done";
    if (i === current) return status === "delivered" ? "done" : "current";
    return "todo";
  };
  const isCurrent = (i: number) => !stopped && i === current;
  const timeOf = (i: number) => (illustrative ? undefined : times[PATH_STOPS[i]]);
  const capsuleTone = stopped ? "stopped" : "live";
  const at = STOP_POINTS[current];
  const drawn = stopped ? 0 : STOP_FRACTION[current];

  return (
    <div className={cn("w-full", className)} aria-hidden={illustrative || undefined}>
      {/* Laptop and up */}
      <div className="hidden md:block">
        {/* overflow-x-clip: the full-width travel layer is translated, so its box would widen the page */}
        <div className="relative overflow-x-clip">
          <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full overflow-visible" aria-hidden="true" focusable="false">
            <path d={PATH_D} fill="none" stroke="var(--color-ink)" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
            <path
              d={PATH_D}
              fill="none"
              stroke="var(--color-ink)"
              strokeWidth={3}
              strokeLinecap="round"
              pathLength={1}
              strokeDasharray="1 1"
              strokeDashoffset={1 - drawn}
              className="capsule-travel-line"
            />
            {STOP_POINTS.map((p, i) => {
              const s = stateOf(i);
              return (
                <circle
                  key={PATH_STOPS[i]}
                  cx={p.x}
                  cy={p.y}
                  r={5}
                  fill={s === "done" || s === "current" ? "var(--color-ink)" : "var(--color-canvas)"}
                  stroke={s === "skipped" ? "var(--color-grey-400)" : "var(--color-ink)"}
                  strokeWidth={1.5}
                />
              );
            })}
          </svg>
          <div
            className="capsule-travel pointer-events-none absolute inset-0"
            style={{ transform: `translate(${(at.x / W) * 100}%, ${(at.y / H) * 100}%)` }}
          >
            <Capsule size="lg" tone={capsuleTone} className="absolute top-0 left-0 -translate-x-1/2 -translate-y-1/2" />
          </div>
        </div>
        <ol
          aria-label="Order progress"
          className="mt-6 grid grid-cols-6 border-t border-hairline"
        >
          {PATH_STOPS.map((stop, i) => (
            <StopItem key={stop} label={STATUS_LABEL[stop]} state={stateOf(i)} current={isCurrent(i)} time={timeOf(i)} illustrative={illustrative} layout="column" />
          ))}
        </ol>
      </div>

      {/* Phone */}
      <div className="relative md:hidden">
        <div aria-hidden="true" className="absolute top-7 bottom-7 left-5 w-px -translate-x-1/2 bg-ink" />
        <div
          aria-hidden="true"
          className="capsule-travel pointer-events-none absolute top-2 left-5"
          style={{ transform: `translateY(${current * ROW_REM}rem)` }}
        >
          <Capsule size="sm" orientation="vertical" tone={capsuleTone} className="-translate-x-1/2" />
        </div>
        <ol aria-label="Order progress">
          {PATH_STOPS.map((stop, i) => (
            <StopItem key={stop} label={STATUS_LABEL[stop]} state={stateOf(i)} current={isCurrent(i)} time={timeOf(i)} illustrative={illustrative} layout="row" />
          ))}
        </ol>
      </div>

      {stopped && reason && !illustrative && (
        <p className="mt-5 flex items-center gap-2 text-base text-danger">
          <IconX />
          <span>
            {reason}
            {stoppedAt && (
              <>
                {" · "}
                <time dateTime={stoppedAt} className="font-mono text-sm">
                  {formatTime(stoppedAt)}
                </time>
              </>
            )}
          </span>
        </p>
      )}
    </div>
  );
}

const STATE_WORD: Record<StopState, string> = {
  done: "done",
  current: "current step",
  todo: "not yet",
  skipped: "skipped",
};

function StopIcon({ state }: { state: StopState }) {
  if (state === "done") return <IconCheck size={18} />;
  if (state === "current") return <IconDot size={18} />;
  return <IconCircle size={18} />;
}

function StopItem({
  label,
  state,
  current,
  time,
  illustrative,
  layout,
}: {
  label: string;
  state: StopState;
  current: boolean;
  time?: string;
  illustrative: boolean;
  layout: "column" | "row";
}) {
  const tone = state === "todo" || state === "skipped" ? "text-grey-500" : "text-ink";
  const weight = current && state !== "skipped" ? "font-semibold" : "font-normal";
  const timeEl = illustrative ? null : time ? (
    <time dateTime={time} className="font-mono text-sm text-grey-600">
      {formatTime(time)}
    </time>
  ) : (
    <span className="font-mono text-sm text-grey-500" aria-hidden="true">
      —
    </span>
  );

  if (layout === "column") {
    return (
      <li aria-current={current ? "step" : undefined} className={cn("relative px-2 pt-4 text-center", tone)}>
        {current && state !== "skipped" && <span aria-hidden="true" className="absolute -top-px left-0 h-0.75 w-full bg-ink" />}
        <span className={cn("flex flex-col items-center gap-1 text-base", weight)}>
          <StopIcon state={state} />
          <span className="whitespace-nowrap">
            {label}
            <span className="sr-only">, {STATE_WORD[state]}</span>
          </span>
        </span>
        <span className="mt-1 block">{timeEl}</span>
      </li>
    );
  }
  return (
    <li aria-current={current ? "step" : undefined} className={cn("flex h-14 items-center gap-3 pl-12", tone)}>
      <span className={cn("inline-flex flex-1 items-center gap-1.5 text-base", weight)}>
        <StopIcon state={state} />
        {label}
        <span className="sr-only">, {STATE_WORD[state]}</span>
      </span>
      {timeEl}
    </li>
  );
}
