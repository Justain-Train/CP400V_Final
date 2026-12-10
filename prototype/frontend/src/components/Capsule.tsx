// The order capsule: Hatch's one gradient object. Purely decorative: it never carries text and is hidden from
// assistive tech; status words always sit beside it.
import { cn } from "../lib/cn";

export type CapsuleSize = "xs" | "sm" | "md" | "lg" | "xl";
export type CapsuleTone = "live" | "stopped" | "empty";

const horizontal: Record<CapsuleSize, string> = {
  xs: "h-2.5 w-6", // 10x24: row marker on boards and tables
  sm: "h-4 w-10", // 16x40
  md: "h-6.5 w-16", // 26x64: restaurant cards
  lg: "h-12.5 w-33", // 50x132: tracking path
  xl: "h-21 w-55", // 84x220: hero object
};
const vertical: Record<CapsuleSize, string> = {
  xs: "h-6 w-2.5",
  sm: "h-10 w-4",
  md: "h-16 w-6.5",
  lg: "h-33 w-12.5",
  xl: "h-55 w-21",
};

export interface CapsuleProps {
  size?: CapsuleSize;
  /** live: the iridescent capsule; stopped: greyed and struck through (rejected, cancelled); empty: outline only */
  tone?: CapsuleTone;
  orientation?: "horizontal" | "vertical";
  className?: string;
}

export function Capsule({ size = "md", tone = "live", orientation = "horizontal", className }: CapsuleProps) {
  const dims = (orientation === "vertical" ? vertical : horizontal)[size];
  if (tone === "empty") {
    return (
      <span aria-hidden="true" className={cn("inline-block shrink-0 rounded-pill border border-dashed border-grey-400", dims, className)} />
    );
  }
  // Layers are stacked with grid (not position: relative) so callers can position the capsule freely
  return (
    <span aria-hidden="true" className={cn("inline-grid shrink-0", dims, className)}>
      <span className={cn("capsule col-start-1 row-start-1", tone === "stopped" && "opacity-55 grayscale")} />
      {tone === "stopped" && (
        <span
          className={cn(
            "col-start-1 row-start-1 place-self-center rounded-pill bg-ink",
            orientation === "vertical" ? "h-[112%] w-0.5 rotate-[14deg]" : "h-0.5 w-[112%] -rotate-[14deg]",
          )}
        />
      )}
    </span>
  );
}
