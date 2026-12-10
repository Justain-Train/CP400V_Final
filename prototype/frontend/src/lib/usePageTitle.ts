import { useEffect } from "react";

/** Sets document.title as "<title> · Hatch" */
export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = title ? `${title} · Hatch` : "Hatch";
  }, [title]);
}
