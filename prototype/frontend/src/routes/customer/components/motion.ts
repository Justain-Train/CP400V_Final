// Customer-screen motion (DIRECTION.md "Motion"). Every helper here is WAAPI on transform/opacity only, never
// blocks input (pointer-events: none on anything it creates) and honours prefers-reduced-motion.
const EASE_ENTER = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const EASE_MOVE = "cubic-bezier(0.65, 0, 0.45, 1)";

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function inViewport(r: DOMRect): boolean {
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth;
}

/** The first cart target ([data-cart-target]) that is visible on screen: the top-bar pill, else the cart panel. */
function visibleCartTarget(): HTMLElement | null {
  const all = Array.from(document.querySelectorAll<HTMLElement>("[data-cart-target]"));
  return all.find((el) => inViewport(el.getBoundingClientRect())) ?? null;
}

/** A very slight settle on the cart count after something lands in it (200ms, ease-out). */
function settle(target: HTMLElement, reduced: boolean) {
  target.animate(
    reduced
      ? [{ opacity: 0.4 }, { opacity: 1 }]
      : [{ transform: "scale(1.12)" }, { transform: "scale(1)" }],
    { duration: 200, easing: EASE_ENTER },
  );
}

/**
 * Item added: a small capsule travels from the Add button into the cart (320ms, ease-in-out, since it moves
 * across the screen), then the cart count settles. Reduced motion: no travel, the count just fades in.
 * Explains where the dish went (spatial consistency). Fired by a click, never by polling.
 */
export function flyToCart(from: HTMLElement | null) {
  // Measure now: the Add button is replaced by a stepper on the next render
  const a = from?.isConnected ? from.getBoundingClientRect() : null;
  // Wait one frame so the cart count has re-rendered with the new number before we look for it
  requestAnimationFrame(() => {
    const target = visibleCartTarget();
    if (!target) return;
    const reduced = prefersReducedMotion();
    if (reduced || !a || a.width === 0) {
      settle(target, reduced);
      return;
    }
    const b = target.getBoundingClientRect();
    const w = 40;
    const h = 16;
    const x0 = a.left + a.width / 2 - w / 2;
    const y0 = a.top + a.height / 2 - h / 2;
    const dx = b.left + b.width / 2 - w / 2 - x0;
    const dy = b.top + b.height / 2 - h / 2 - y0;

    const dot = document.createElement("span");
    dot.setAttribute("aria-hidden", "true");
    dot.className = "capsule pointer-events-none fixed top-0 left-0 z-50";
    // CSSOM style writes are allowed under the strict CSP (style-src 'self' blocks only style attributes/elements)
    dot.style.width = `${w}px`;
    dot.style.height = `${h}px`;
    dot.style.transform = `translate(${x0}px, ${y0}px)`;
    document.body.appendChild(dot);

    const anim = dot.animate(
      [
        { transform: `translate(${x0}px, ${y0}px) scale(1)`, opacity: 1 },
        { transform: `translate(${x0 + dx}px, ${y0 + dy}px) scale(0.55)`, opacity: 0.9 },
      ],
      { duration: 320, easing: EASE_MOVE, fill: "forwards" },
    );
    const done = () => {
      dot.remove();
      settle(target, false);
    };
    anim.onfinish = done;
    anim.oncancel = () => dot.remove();
  });
}

/** A real status change: the headline arrives with a 200ms fade and 6px rise (reduced motion: fade only). */
export function reveal(el: HTMLElement | null) {
  if (!el) return;
  const reduced = prefersReducedMotion();
  el.animate(
    reduced
      ? [{ opacity: 0 }, { opacity: 1 }]
      : [
          { opacity: 0, transform: "translateY(6px)" },
          { opacity: 1, transform: "translateY(0)" },
        ],
    { duration: 200, easing: EASE_ENTER },
  );
}
