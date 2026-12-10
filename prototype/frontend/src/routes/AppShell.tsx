// Signed-in layout: skip link, top bar, main landmark, footer. On every in-app navigation focus moves to the
// new page's heading so screen-reader and keyboard users land at the start of the content.
import { useEffect, useRef, useState } from "react";
import { Outlet, useLocation } from "react-router";
import { Footer } from "../components/Footer";
import { TopBar, TopBarSlotProvider } from "../components/TopBar";
import { useAuth } from "../lib/auth";

export function SkipLink() {
  return (
    <a
      href="#main"
      className="fixed top-3 left-3 z-50 -translate-y-24 rounded-pill bg-ink px-5 py-3 text-base text-white no-underline focus-visible:translate-y-0"
    >
      Skip to content
    </a>
  );
}

export function useFocusHeadingOnNavigate() {
  const { pathname } = useLocation();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const target = document.querySelector<HTMLElement>("#main h1") ?? document.getElementById("main");
    if (!target) return;
    if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
  }, [pathname]);
}

export function AppShell() {
  const { user, signOut } = useAuth();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useFocusHeadingOnNavigate();
  if (!user) return null; // RequireRole wraps every child route

  return (
    <TopBarSlotProvider slot={slot}>
      <div className="flex min-h-dvh flex-col">
        <SkipLink />
        <TopBar user={user} onSignOut={signOut} slotRef={setSlot} />
        {/* min-h-dvh: the footer starts below the first screen, so data arriving never pushes it out of view (layout shift) */}
        <main id="main" tabIndex={-1} className="mx-auto min-h-dvh w-full max-w-[84rem] flex-1 px-6 pt-8 outline-none md:px-12 md:pt-12">
          <Outlet />
        </main>
        <Footer />
      </div>
    </TopBarSlotProvider>
  );
}
