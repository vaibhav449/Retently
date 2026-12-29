import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { type Section, SECTIONS } from "@/lib/sections";
import { cn } from "@/lib/utils";

/** The content column every signed-in page uses. */
export function PageShell({
  children,
  className,
  width = "default",
}: {
  children: ReactNode;
  className?: string;
  width?: "default" | "wide";
}) {
  return (
    <main
      className={cn(
        "mx-auto flex w-full flex-1 flex-col gap-6 px-4 py-8 sm:px-8 sm:py-11 lg:gap-8",
        width === "wide" ? "max-w-[78rem]" : "max-w-4xl",
        className,
      )}
    >
      {children}
    </main>
  );
}

/** A page's title, its section badge, a line about it, and its main action. */
export function PageHeader({
  title,
  description,
  action,
  section,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  section?: Section;
}) {
  const meta = section ? SECTIONS[section] : null;
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-3">
        {meta && (
          <span
            className="hue-chip self-start"
            style={{ "--hue": meta.hue } as React.CSSProperties}
          >
            <meta.icon aria-hidden className="size-3.5" />
            {meta.label}
          </span>
        )}
        <h1 className="font-display text-4xl leading-[1.02] font-bold tracking-tight sm:text-5xl">
          {title}
        </h1>
        {description && (
          <p className="text-muted-foreground max-w-xl text-sm leading-relaxed sm:text-base">
            {description}
          </p>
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
      className="text-muted-foreground hover:text-foreground flex items-center gap-1 self-start text-sm font-medium transition-colors"
    >
      <ArrowLeft aria-hidden className="size-4" />
      {children}
    </Link>
  );
}

/** A soft loading line for Suspense fallbacks. */
export function Loading({ children }: { children: ReactNode }) {
  return (
    <p className="text-muted-foreground flex items-center gap-2 text-sm">
      <span aria-hidden className="bg-primary/60 size-2 animate-pulse rounded-full" />
      {children}
    </p>
  );
}
