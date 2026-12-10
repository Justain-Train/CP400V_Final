// Admin table pieces: a labelled filter select, and a horizontally scrollable table region. On narrow screens the
// region scrolls sideways with a visible hint and a sticky first column; it is keyboard focusable so arrow keys
// scroll it (WCAG 2.1.1).
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "../../../lib/cn";
import { IconArrowRight } from "../../../components/icons";

export function FilterSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      <span className="relative inline-flex">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value as T)}
          className="min-h-12 w-full min-w-[14rem] cursor-pointer appearance-none rounded-field border border-grey-400 bg-surface py-2 pr-11 pl-4 text-base text-ink transition-[border-color] duration-200 ease-enter hover:border-grey-600 sm:w-auto"
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          width={18}
          height={18}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2"
        >
          <path d="M5.5 8l4.5 4.5L14.5 8" />
        </svg>
      </span>
    </div>
  );
}

/** Wraps a <table>; the caption id names the scroll region. */
export function TableScroller({ captionId, summary, children }: { captionId: string; summary: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  // Layout effect: measured before paint, so the hint never pops in after the table is visible
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setOverflows(el.scrollWidth > el.clientWidth + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="flex flex-col gap-2">
      {/* The visible summary (the real <caption> is for assistive tech, since a caption would scroll away). */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <p aria-hidden="true" className="text-base text-grey-700">
          {summary}
        </p>
        <p className={cn("flex min-h-6 items-center gap-2 text-sm text-grey-600", !overflows && "hidden")}>
          Scroll sideways to see every column
          <IconArrowRight size={16} />
        </p>
      </div>
      <div
        ref={ref}
        role="region"
        aria-labelledby={captionId}
        tabIndex={overflows ? 0 : -1}
        className="overflow-x-auto rounded-card border border-hairline bg-surface"
      >
        {children}
      </div>
    </div>
  );
}

export const th = "border-b border-ink px-4 py-3 text-left text-sm font-medium whitespace-nowrap text-ink";
export const td = "border-b border-hairline px-4 py-3 align-middle text-base";
/** First column stays put while the rest scroll on small screens */
export const stickyCell = "sticky left-0 z-[1] bg-surface";
