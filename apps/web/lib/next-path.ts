/** The page inside this app that `next` names, or "/" for anything else: never another site. */
export function safeNextPath(next: string | string[] | null | undefined): string {
  if (typeof next !== "string" || !next.startsWith("/")) return "/";
  try {
    // The browser's own rules decide what "//x" and "/\x" mean, so they decide here too.
    const url = new URL(next, "http://app.invalid");
    if (url.origin !== "http://app.invalid") return "/";
    return url.pathname + url.search;
  } catch {
    return "/";
  }
}

/** /login, which returns to `next` after signing in. */
export const loginPath = (next?: string | null): string => authPath("/login", next);

/** /login or /signup with the same `next`, so switching between them keeps it. */
export function authPath(page: "/login" | "/signup", next?: string | null): string {
  const target = safeNextPath(next);
  return target === "/" ? page : `${page}?next=${encodeURIComponent(target)}`;
}
