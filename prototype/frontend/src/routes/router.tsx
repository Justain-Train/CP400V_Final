// Every screen in design/BRIEF.md section 4. Customer screens live in routes/customer/*, restaurant, courier
// and admin screens in routes/staff/*. Guards: RequireRole (the backend enforces the same rules).
import { Suspense, lazy } from "react";
import { Navigate, createBrowserRouter, type RouteObject } from "react-router";
import { AppShell } from "./AppShell";
import { AuthLayout } from "./auth/AuthLayout";
import { CreateAccount } from "./auth/CreateAccount";
import { SignIn } from "./auth/SignIn";
import { Checkout } from "./customer/Checkout";
import { Menu } from "./customer/Menu";
import { MyOrders } from "./customer/MyOrders";
import { RestaurantList } from "./customer/RestaurantList";
import { Tracking } from "./customer/Tracking";
import { NotFound } from "./NotFound";
import { HomeRedirect, RequireRole } from "./RequireRole";
import { Root } from "./Root";
import { AdminOrders } from "./staff/admin/Orders";
import { AdminUsers } from "./staff/admin/Users";
import { CourierAvailable } from "./staff/courier/Available";
import { CourierDeliveries } from "./staff/courier/Deliveries";
import { RestaurantBoard } from "./staff/restaurant/Board";

// Dev-only component gallery; import.meta.env.DEV is false in `vite build`, so it is left out of the bundle
const Gallery = import.meta.env.DEV ? lazy(() => import("./dev/Gallery").then((m) => ({ default: m.Gallery }))) : null;
const devRoutes: RouteObject[] = Gallery ? [{ path: "__gallery", element: <Suspense fallback={null}><Gallery /></Suspense> }] : [];

export const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      { index: true, element: <HomeRedirect /> },
      {
        element: <AuthLayout />,
        children: [
          { path: "sign-in", element: <SignIn /> },
          { path: "create-account", element: <CreateAccount /> },
        ],
      },
      {
        element: <RequireRole roles={["customer", "restaurant", "courier", "admin"]} />,
        children: [
          {
            element: <AppShell />,
            children: [
              {
                element: <RequireRole roles={["customer"]} />,
                children: [
                  { path: "restaurants", element: <RestaurantList /> },
                  { path: "restaurants/:restaurantId", element: <Menu /> },
                  { path: "checkout", element: <Checkout /> },
                  { path: "orders", element: <MyOrders /> },
                ],
              },
              ...devRoutes,
              // Any role; the backend answers 403 for someone else's order
              { path: "orders/:orderId", element: <Tracking /> },
              {
                element: <RequireRole roles={["restaurant"]} />,
                children: [{ path: "restaurant", element: <RestaurantBoard /> }],
              },
              {
                element: <RequireRole roles={["courier"]} />,
                children: [
                  { path: "courier", element: <CourierAvailable /> },
                  { path: "courier/deliveries", element: <CourierDeliveries /> },
                ],
              },
              {
                element: <RequireRole roles={["admin"]} />,
                children: [
                  { path: "admin", element: <Navigate to="/admin/orders" replace /> },
                  { path: "admin/orders", element: <AdminOrders /> },
                  { path: "admin/users", element: <AdminUsers /> },
                ],
              },
            ],
          },
        ],
      },
      { element: <AuthLayout />, children: [{ path: "*", element: <NotFound /> }] },
    ],
  },
]);
