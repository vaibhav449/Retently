import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

// The building blocks of every page, on the React Bits Pro "App UI" pattern: a quiet grey frame
// that carries the title, with a white body set into it, and hairlines instead of shadows.

/** The frame. Put a PanelHead, one or more PanelBody, and a PanelFoot in it. */
export function Panel({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={cn("bg-muted flex min-w-0 flex-col gap-1 rounded-xl border p-1", className)}
      {...props}
    />
  );
}

/** The title row on the frame, with room for one small thing at its end. */
export function PanelHead({
  id,
  title,
  description,
  tabIndex,
  children,
}: {
  id?: string;
  title: ReactNode;
  description?: ReactNode;
  /** -1 when a link on the page jumps to this heading. */
  tabIndex?: number;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2">
      <div className="min-w-0">
        <h2 id={id} tabIndex={tabIndex} className="scroll-mt-20 text-sm font-medium">
          {title}
        </h2>
        {description && <p className="text-muted-foreground mt-0.5 text-sm">{description}</p>}
      </div>
      {children}
    </div>
  );
}

/** The white sheet set into the frame. Rows go in edge to edge; other content needs padding. */
export function PanelBody({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("bg-background min-w-0 flex-1 overflow-hidden rounded-lg border", className)}
      {...props}
    />
  );
}

/** A quiet line under the body. */
export function PanelFoot({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "text-muted-foreground flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-1.5 text-[0.8125rem]",
        className,
      )}
      {...props}
    />
  );
}

/** A link at the end of a PanelHead. */
export function PanelLink({ className, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link
      className={cn(
        "text-muted-foreground hover:text-foreground -my-1 rounded-sm py-1 text-[0.8125rem] font-medium transition-colors",
        className,
      )}
      {...props}
    />
  );
}

/** A whole row that opens something. The arrow says so. */
export function RowLink({ className, children, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link
      className={cn(
        "hover:bg-accent group flex items-center gap-3 px-4 py-3 text-sm transition-colors focus-visible:outline-offset-[-2px]",
        className,
      )}
      {...props}
    >
      {children}
      <ChevronRight
        aria-hidden
        className="text-muted-foreground/60 group-hover:text-foreground size-4 shrink-0 transition-colors"
      />
    </Link>
  );
}

/** A line of text that opens to more. */
export function Disclosure({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <details className={cn("group", className)}>
      <summary className="text-muted-foreground hover:text-foreground flex w-fit cursor-pointer list-none items-center gap-1 rounded-sm transition-colors [&::-webkit-details-marker]:hidden">
        {label}
        <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90" />
      </summary>
      {children}
    </details>
  );
}

/** Figures in one sheet, parted by hairlines. */
export function Stats({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={label} className="bg-muted rounded-xl border p-1">
      <dl
        className={cn(
          "bg-border grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-clip-padding lg:grid-cols-4",
          className,
        )}
      >
        {children}
      </dl>
    </section>
  );
}

export function Stat({
  label,
  value,
  hint,
  href,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  /** Makes the whole cell a link. */
  href?: string;
}) {
  return (
    <div
      className={cn(
        "bg-background relative flex flex-col gap-1 px-4 py-3.5",
        href && "hover:bg-muted transition-colors",
      )}
    >
      <dt className="text-muted-foreground text-[0.8125rem]">
        {href ? (
          <a href={href} className="after:absolute after:inset-0">
            {label}
          </a>
        ) : (
          label
        )}
      </dt>
      <dd className="text-2xl font-medium">{value}</dd>
      {hint && <dd className="text-muted-foreground text-[0.8125rem]">{hint}</dd>}
    </div>
  );
}

export type MemoryState = "solid" | "steady" | "fading" | "misconception" | "fresh";

/** A memory state: its colour as a dot, its name in ink. */
export function StateLabel({ state, children }: { state: MemoryState; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-hidden
        className="size-2 shrink-0 rounded-full"
        style={{ background: `var(--${state})` }}
      />
      {children}
    </span>
  );
}

/** Nothing here yet: what this place is for, and the one thing to do about it. */
export function Empty({
  icon,
  title,
  children,
  action,
  heading: Heading = "h2",
}: {
  icon?: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  heading?: "h1" | "h2";
}) {
  return (
    <Panel>
      <PanelBody className="flex min-h-72 flex-col items-center justify-center gap-4 px-6 py-12 text-center">
        {icon && (
          <span className="text-muted-foreground [&_svg]:size-5 [&_svg]:stroke-[1.75]">{icon}</span>
        )}
        <div className="flex flex-col items-center gap-1.5">
          <Heading className="text-base font-semibold text-balance">{title}</Heading>
          {children && (
            <p className="text-muted-foreground max-w-sm text-sm text-pretty">{children}</p>
          )}
        </div>
        {action}
      </PanelBody>
    </Panel>
  );
}
