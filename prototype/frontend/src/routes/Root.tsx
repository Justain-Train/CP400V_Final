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
          <ScrollRestoration />
        </ToastProvider>
      </CartProvider>
    </AuthProvider>
  );
}
