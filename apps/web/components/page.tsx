import { ArrowLeft, LoaderCircle } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The content column every signed-in page uses. It starts at the same place on every page;
 * "reading" keeps the lines short, for forms and text.
 */
export function PageShell({
  children,
  className,
  width = "reading",
}: {
  children: ReactNode;
  className?: string;
  width?: "reading" | "wide";
}) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-8 sm:py-10">
      <div className={cn("flex flex-col gap-6", width === "reading" && "max-w-3xl", className)}>
        {children}
      </div>
    </main>
  );
}

/** A page's title, a line about it, and its main action. */
export function PageHeader({
  title,
  description,
  action,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
      <div className="flex min-w-0 flex-col gap-1.5">
        <h1 className="text-2xl font-semibold text-balance">{title}</h1>
        {description && (
          <p className="text-muted-foreground max-w-2xl text-sm text-pretty">{description}</p>
        )}
      </div>
      {action}
    </div>
  );
}

/** A "back to the list" link above a page's title. */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="text-muted-foreground hover:text-foreground -mb-3 flex items-center gap-1.5 self-start rounded-sm text-sm transition-colors"
    >
      <ArrowLeft aria-hidden className="size-3.5" />
      {children}
    </Link>
  );
}

/** What is being fetched, for Suspense fallbacks. */
export function Loading({ children }: { children: ReactNode }) {
  return (
    <p className="text-muted-foreground flex items-center gap-2 text-sm">
      <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
      {children}
    </p>
  );
}
