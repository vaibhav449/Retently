import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Not found · Retently" };

export default function NotFound() {
  return (
    <>
      <header className="flex h-16 items-center px-4 sm:px-8">
        <Logo />
      </header>
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col items-start justify-center gap-6 px-4 pb-24">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-semibold">Page not found</h1>
          <p className="text-muted-foreground text-sm">
            The link may be broken, or the page may have moved. Your notes and reviews are safe.
          </p>
        </div>
        <Link href="/" className={buttonVariants()}>
          Back to today
        </Link>
      </main>
    </>
  );
}
