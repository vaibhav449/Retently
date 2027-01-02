import Link from "next/link";
import { cn } from "@/lib/utils";

/** The Retently mark: a memory fades, a review (the dot) lifts it, and it fades slower. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      className={cn("size-6 shrink-0", className)}
    >
      <path d="M2.8 4.2C3.2 12.4 5 17.4 9 20M9 6.2c1.4 6.4 5.2 10.4 12.2 11.6" />
      <circle cx="9" cy="5.6" r="3.1" stroke="none" className="fill-solid" />
    </svg>
  );
}

export function Logo({ className, asLink = true }: { className?: string; asLink?: boolean }) {
  const content = (
    <>
      <LogoMark />
      <span className="text-[1.0625rem] leading-none font-semibold tracking-tight">Retently</span>
    </>
  );
  const classes = cn("inline-flex items-center gap-2 rounded-sm", className);
  return asLink ? (
    <Link href="/" className={classes}>
      {content}
    </Link>
  ) : (
    <span className={classes}>{content}</span>
  );
}
