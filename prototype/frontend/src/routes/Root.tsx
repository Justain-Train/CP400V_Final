// App-wide providers. Lives inside the router so AuthProvider can navigate on 401.
import { Outlet, ScrollRestoration } from "react-router";
import { ToastProvider } from "../components/Toast";
import { AuthProvider } from "../lib/auth";
import { CartProvider } from "../lib/cart";

export function Root() {
  return (
    <AuthProvider>
      <CartProvider>
        <ToastProvider>
          <Outlet />
          {/* A fresh document load has location.key "default" on every page, so key those by path: a reload keeps
              its own scroll, but a different page never inherits another page's position (it then jumped on load) */}
          <ScrollRestoration getKey={(loc) => (loc.key === "default" ? loc.pathname : loc.key)} />
        </ToastProvider>
      </CartProvider>
    </AuthProvider>
  );
}
