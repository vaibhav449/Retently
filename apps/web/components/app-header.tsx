import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { SignOutButton } from "@/app/sign-out-button";
import { getSession } from "@/lib/session";
import { Logo } from "./logo";
import { NavLinks, NavList } from "./nav-links";
import { ThemeToggle } from "./theme-toggle";

export function AppHeader({ focus = false }: { focus?: boolean }) {
  if (focus) {
    return (
      <header className="bg-sidebar border-b">
        <div className="mx-auto flex h-18 max-w-5xl items-center justify-between gap-4 px-4 sm:px-8">
          <Logo />
          <div className="flex items-center gap-3 sm:gap-5">
            <Link
              href="/"
              className="text-muted-foreground hover:text-foreground flex items-center gap-2 text-sm font-medium"
            >
              <ArrowLeft aria-hidden className="size-4" />
              Exit review
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className="bg-background/85 sticky top-0 z-40 border-b backdrop-blur-xl">
      <div className="mx-auto grid w-full max-w-7xl grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 pt-3 sm:px-8 lg:h-18 lg:grid-cols-[1fr_auto_1fr] lg:py-0">
        <Logo className="col-start-1 row-start-1 justify-self-start" />
        <div className="col-span-2 col-start-1 row-start-2 min-w-0 lg:col-span-1 lg:col-start-2 lg:row-start-1">
          <Suspense fallback={<NavList pathname={null} />}>
            <NavLinks />
          </Suspense>
        </div>
        <div className="col-start-2 row-start-1 flex items-center gap-2 justify-self-end lg:col-start-3">
          <ThemeToggle />
          <Suspense>
            <Account />
          </Suspense>
        </div>
      </div>
    </header>
  );
}

async function Account() {
  const session = await getSession();
  if (!session) return null;
  const { name, email } = session.user;
  const initial = (name || email).trim().charAt(0).toUpperCase();

  return (
    <details className="group relative">
      <summary
        aria-label="Account"
        title={name || email}
        className="brand-gradient grid size-9 cursor-pointer list-none place-items-center rounded-full text-sm font-bold text-white shadow-[0_6px_16px_-8px_#6d28d9] [&::-webkit-details-marker]:hidden"
      >
        {initial}
      </summary>
      <div className="bg-card absolute right-0 top-12 z-50 grid w-56 gap-2 rounded-xl border p-3 shadow-lg">
        <p className="truncate px-1 text-sm font-semibold">{name}</p>
        <p className="text-muted-foreground truncate px-1 text-xs">{email}</p>
        <SignOutButton size="sm" />
      </div>
    </details>
  );
}
