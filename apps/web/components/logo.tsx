import Link from "next/link";
import { cn } from "@/lib/utils";

/** The Retently mark: a memory orbit, a node on the ring and one at the centre. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "brand-gradient grid size-9 shrink-0 place-items-center rounded-[0.8rem] text-white shadow-[0_6px_18px_-6px_#6d28d9]",
        className,
      )}
    >
      <svg viewBox="0 0 24 24" className="size-[58%]" fill="none">
        <ellipse
          cx="12"
          cy="12"
          rx="9"
          ry="5"
          stroke="currentColor"
          strokeWidth="1.6"
          transform="rotate(-28 12 12)"
        />
        <circle cx="12" cy="12" r="2.6" fill="currentColor" />
        <circle cx="19.2" cy="7.2" r="1.7" fill="#fde68a" />
      </svg>
    </span>
  );
}

export function Logo({ className, asLink = true }: { className?: string; asLink?: boolean }) {
  const content = (
    <>
      <LogoMark />
      <span className="font-display text-[1.6rem] leading-none font-bold tracking-tight">
        Retently
      </span>
    </>
  );
  const classes = cn("inline-flex items-center gap-2.5", className);
  return asLink ? (
    <Link href="/" className={classes}>
      {content}
    </Link>
  ) : (
    <span className={classes}>{content}</span>
  );
}
