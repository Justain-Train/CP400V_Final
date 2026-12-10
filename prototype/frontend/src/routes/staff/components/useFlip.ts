// FLIP for rows that change group (restaurant board): when a row's group changes between renders, it glides from
// where it was to where it now is. Transform only, Web Animations API, interruptible (a running move is cancelled
// and restarted from the current spot). Rows that only shift because a neighbour left do not move (DIRECTION:
// nothing else moves on poll). Reduced motion: the row appears in its new place instantly.
import { useLayoutEffect, useRef, type RefObject } from "react";

const MOVE_MS = 240; // a "small change" that crosses the screen: snappy, under 300ms
const EASE_MOVE = "cubic-bezier(0.65, 0, 0.45, 1)"; // --ease-move in styles/index.css

interface Spot {
  x: number;
  y: number;
  group: string;
}

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Put data-flip-id and data-flip-group on each row inside `container`. `version` changes whenever the rows may
 * have moved (pass the data array).
 */
export function useFlip(container: RefObject<HTMLElement | null>, version: unknown): void {
  const last = useRef(new Map<string, Spot>());

  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    const reduce = reducedMotion();
    const next = new Map<string, Spot>();
    const rows = root.querySelectorAll<HTMLElement>("[data-flip-id]");
    for (const el of rows) {
      const id = el.dataset.flipId!;
      const group = el.dataset.flipGroup ?? "";
      // Interrupted mid-move: remember the offset it is drawn at right now, so the next move starts from
      // where the row visibly is (not from where the last move would have ended), then measure without it
      let ox = 0;
      let oy = 0;
      const running = el.getAnimations().filter((a) => a.id === "flip");
      if (running.length) {
        const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
        ox = m.m41;
        oy = m.m42;
        for (const a of running) a.cancel();
      }
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue; // inside a closed <details>
      const spot = { x: r.left + window.scrollX, y: r.top + window.scrollY, group };
      next.set(id, spot);
      const prev = last.current.get(id);
      const inFlight = ox !== 0 || oy !== 0;
      if (!prev || reduce || (prev.group === group && !inFlight)) continue;
      const dx = prev.x + ox - spot.x;
      const dy = prev.y + oy - spot.y;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      const anim = el.animate(
        [
          { transform: `translate(${dx}px, ${dy}px)`, zIndex: 1 },
          { transform: "translate(0, 0)", zIndex: 1 },
        ],
        { duration: MOVE_MS, easing: EASE_MOVE },
      );
      anim.id = "flip";
    }
    last.current = next;
  }, [container, version]);
}
