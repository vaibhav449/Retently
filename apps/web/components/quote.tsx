import Link from "next/link";
import type { ReactNode } from "react";

interface QuoteProps {
  children: ReactNode;
  /** The note or PDF the words come from. */
  title: string;
  page?: number | null;
  /** Opens that place. */
  href?: string;
}

/** Words from the student's own notes, and where they stand. */
export function Quote({ children, title, page, href }: QuoteProps) {
  const source = `${title}${page == null ? "" : `, page ${page}`}`;
  return (
    <figure className="border-input border-s-2 ps-3">
      <blockquote className="wrap-break-word">{children}</blockquote>
      <figcaption className="text-muted-foreground mt-1 text-[0.8125rem] wrap-break-word">
        {href ? (
          <Link
            href={href}
            className="hover:text-foreground decoration-foreground/25 rounded-sm underline underline-offset-3 transition-colors"
          >
            {source}
          </Link>
        ) : (
          source
        )}
      </figcaption>
    </figure>
  );
}
