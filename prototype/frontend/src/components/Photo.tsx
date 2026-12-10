// A bundled stock photo (served same-origin from /images/, so the CSP stays img-src 'self'). It fills its parent,
// which owns the size (aspect-ratio or fixed box, so nothing shifts) and the fallback background (the restaurant's
// colour block or a neutral tile). The photo fades in over 200ms on load (opacity only; instant under reduced motion)
// and removes itself if it fails, leaving the fallback.
import { useCallback, useState } from "react";
import { cn } from "../lib/cn";

const SAFE_PATH = /^\/images\/[a-z0-9-]+(\/[a-z0-9-]+)*\.(jpg|png|webp)$/;

export function isPhotoPath(path: string | null | undefined): path is string {
  return typeof path === "string" && SAFE_PATH.test(path);
}

export interface PhotoProps {
  src: string | null | undefined;
  /** Describes the photo; pass "" when the photo only repeats nearby text */
  alt: string;
  width: number;
  height: number;
  className?: string;
  /** Eager for the one image in the first viewport that matters (the menu header) */
  priority?: boolean;
}

export function Photo({ src, alt, width, height, className, priority = false }: PhotoProps) {
  const [state, setState] = useState<"loading" | "loaded" | "failed">("loading");
  // A cached image can finish before React attaches onLoad; check once the element exists
  const ref = useCallback((img: HTMLImageElement | null) => {
    // (failure is left to onError: a not-yet-fetched lazy image can report complete with no pixels)
    if (img?.complete && img.naturalWidth > 0) setState("loaded");
  }, []);

  if (!isPhotoPath(src) || state === "failed") return null;
  return (
    <img
      ref={ref}
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      draggable={false}
      onLoad={() => setState("loaded")}
      onError={() => setState("failed")}
      className={cn(
        "absolute inset-0 size-full object-cover transition-opacity duration-200 ease-enter motion-reduce:transition-none",
        state === "loaded" ? "opacity-100" : "opacity-0",
        className,
      )}
    />
  );
}
