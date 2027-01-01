"use client";

import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SECTION_ORDER, SECTIONS } from "@/lib/sections";
import { cn } from "@/lib/utils";

/** The app's main navigation, with the current section highlighted. Render inside <Suspense>. */
export function NavLinks() {
  return <NavList pathname={usePathname()} />;
}

/**
 * The tab bar (adapted from React Bits Pro `navbar-8`): a pill in the current section's hue
 * slides between tabs. A null pathname highlights nothing (the Suspense fallback).
 */
export function NavList({ pathname }: { pathname: string | null }) {
  const reduce = useReducedMotion();
  return (
    <nav
      aria-label="Main"
      className="bg-muted/70 flex items-center justify-between gap-0.5 rounded-2xl p-1 lg:gap-1"
    >
      {SECTION_ORDER.map((key) => {
        const { href, label, icon: Icon, hue } = SECTIONS[key];
        const active =
          pathname !== null &&
          (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            style={{ "--hue": hue } as React.CSSProperties}
            className={cn(
              "relative flex min-h-10 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors max-[359px]:text-[10px] md:flex-row md:gap-1.5 md:px-2.5 md:text-sm xl:gap-2 xl:px-3.5",
              active
                ? "text-white dark:text-[#0b0d17]"
                : "text-muted-foreground hover:text-(--hue)",
            )}
          >
            {active && (
              <motion.span
                layoutId="nav-pill"
                aria-hidden
                className="absolute inset-0 rounded-xl bg-(--hue) shadow-[0_6px_16px_-6px_var(--hue)]"
                transition={
                  reduce ? { duration: 0 } : { type: "spring", bounce: 0.2, duration: 0.5 }
                }
              />
            )}
            <Icon aria-hidden className="relative size-4" />
            <span className="relative">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
