// Signed-out layout (sign-in, create account, not found): wordmark bar, main, footer.
import { Outlet } from "react-router";
import { Footer } from "../../components/Footer";
import { Wordmark } from "../../components/TopBar";
import { SkipLink, useFocusHeadingOnNavigate } from "../AppShell";

export function AuthLayout() {
  useFocusHeadingOnNavigate();
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <header className="border-b border-hairline">
        <div className="mx-auto flex min-h-18 w-full max-w-[84rem] items-center px-6 md:px-12">
          <Wordmark to="/sign-in" />
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[84rem] flex-1 px-6 pt-10 outline-none md:px-12 md:pt-16">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
