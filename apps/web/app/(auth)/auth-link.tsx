"use client";

import type { Route } from "next";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { authPath, safeNextPath } from "@/lib/next-path";

/** Where to go once signed in: the page in ?next= when it is one of ours, else the start page. */
export const nextAfterAuth = (): Route =>
  safeNextPath(new URLSearchParams(window.location.search).get("next")) as Route;

interface AuthLinkProps {
  page: "/login" | "/signup";
  children: ReactNode;
}

/** The link between signing in and signing up. It keeps ?next=, which is only known per request. */
export function AuthLink(props: AuthLinkProps) {
  return (
    <Suspense fallback={<PlainLink {...props} next={null} />}>
      <NextLink {...props} />
    </Suspense>
  );
}

function NextLink(props: AuthLinkProps) {
  return <PlainLink {...props} next={useSearchParams().get("next")} />;
}

function PlainLink({ page, next, children }: AuthLinkProps & { next: string | null }) {
  return (
    <Link
      href={authPath(page, next)}
      className="text-foreground decoration-foreground/35 hover:decoration-foreground rounded-sm font-medium underline underline-offset-4 transition-colors"
    >
      {children}
    </Link>
  );
}
