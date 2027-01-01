import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";
import { loginPath } from "@/lib/next-path";

const PUBLIC_PAGES = ["/login", "/signup"];

/**
 * Optimistic check only: is there a session cookie at all? It saves a round trip
 * for logged-out visitors but proves nothing, since anyone can set a cookie.
 * Pages and API routes still verify the session themselves (lib/session.ts).
 * The page that was asked for comes along, so a duel's invitation survives signing up.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC_PAGES.includes(pathname)) return NextResponse.next();
  if (getSessionCookie(request)) return NextResponse.next();
  return NextResponse.redirect(new URL(loginPath(pathname + search), request.url));
}

export const config = {
  // API routes answer 401 themselves instead of redirecting; static files need no session.
  matcher: ["/((?!api/|_next/static|_next/image|favicon.ico|robots.txt|study-lamp\\.webp$).*)"],
};
