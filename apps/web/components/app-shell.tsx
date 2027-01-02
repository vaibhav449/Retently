import { ArrowLeft, CircleUserRound } from "lucide-react";
import Link from "next/link";
import { cache, type ReactNode, Suspense } from "react";
import { type Section, SECTION_GROUPS, SECTIONS } from "@/lib/sections";
import { getSession } from "@/lib/session";
import { cn } from "@/lib/utils";
import { AccountMenu } from "./account-menu";
import { Logo } from "./logo";
import { MobileMenu } from "./mobile-menu";
import { ThemeToggle } from "./theme-toggle";

/**
 * The frame of every signed-in page (the pattern of React Bits Pro `app-sidebar-1`). One header
 * that is a sidebar on a wide screen and a bar with a menu button on a narrow one.
 */
export function AppShell({ section, children }: { section: Section; children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <header className="bg-muted sticky top-0 z-40 flex h-14 shrink-0 items-center border-b px-4 lg:h-dvh lg:w-60 lg:flex-col lg:items-stretch lg:border-e lg:border-b-0 lg:px-3">
        <Logo className="lg:mx-2 lg:h-16 lg:self-start" />
        <Navigation section={section} className="max-lg:hidden lg:flex-1 lg:overflow-y-auto" />
        <div className="ms-auto flex items-center gap-1 lg:ms-0 lg:py-3">
          <AccountMenu
            name={
              <Suspense
                fallback={
                  <AccountLabel mark={<CircleUserRound className="size-4" />}>Account</AccountLabel>
                }
              >
                <AccountName />
              </Suspense>
            }
          >
            <Suspense fallback="Loading…">
              <AccountDetails />
            </Suspense>
          </AccountMenu>
          <ThemeToggle />
          <MobileMenu>
            <Navigation section={section} />
          </MobileMenu>
        </div>
      </header>
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}

/** The bar above a review: nothing to wander off to, only the way out. */
export function FocusBar() {
  return (
    <header className="border-b">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4 sm:px-8">
        <Logo />
        <div className="flex items-center gap-2">
          <Link
            href="/"
            className="text-muted-foreground hover:bg-accent hover:text-foreground flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors"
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

function Navigation({ section, className }: { section: Section; className?: string }) {
  return (
    <nav aria-label="Main" className={cn("flex flex-col gap-5", className)}>
      {SECTION_GROUPS.map((group) => (
        <div key={group.label} className="flex flex-col gap-1">
          <p className="text-muted-foreground px-2 text-xs">{group.label}</p>
          <ul className="flex flex-col gap-0.5">
            {group.sections.map((key) => {
              const { href, label, icon: Icon } = SECTIONS[key];
              return (
                <li key={key}>
                  <Link
                    href={href}
                    aria-current={key === section ? "page" : undefined}
                    className="text-muted-foreground hover:bg-accent hover:text-foreground aria-[current=page]:bg-foreground/8 aria-[current=page]:text-foreground flex h-10 items-center gap-2.5 rounded-md px-2 text-sm font-medium transition-colors focus-visible:outline-offset-[-2px] lg:h-8"
                  >
                    <Icon aria-hidden className="size-4" />
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** Read once for the name on the button and the details behind it. */
const accountSession = cache(getSession);

/** The signed-in student: an initial, and the name where there is room for it. */
async function AccountName() {
  const session = await accountSession();
  if (!session) return null;
  const name = (session.user.name || session.user.email).trim();
  return <AccountLabel mark={Array.from(name)[0]?.toUpperCase()}>{name}</AccountLabel>;
}

function AccountLabel({ mark, children }: { mark: ReactNode; children: ReactNode }) {
  return (
    <>
      <span
        aria-hidden
        className="bg-foreground/10 text-foreground grid size-6 shrink-0 place-items-center rounded-full text-xs font-medium"
      >
        {mark}
      </span>
      <span className="max-w-40 min-w-0 truncate max-sm:sr-only">{children}</span>
    </>
  );
}

async function AccountDetails() {
  const session = await accountSession();
  if (!session) return null;
  const { name, email } = session.user;
  return (
    <>
      <span className="text-foreground block truncate text-sm font-medium">{name}</span>
      <span className="text-muted-foreground block truncate text-[0.8125rem]">{email}</span>
    </>
  );
}
