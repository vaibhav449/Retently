import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "./auth";
import { loginPath } from "./next-path";

/**
 * The real session check: looks the cookie's token up in the `sessions` table.
 * proxy.ts only checks that a cookie exists, so every page and route calls this.
 * Reads request headers, so callers must render inside <Suspense>.
 */
export async function getSession() {
  // Read headers before touching auth: it marks the route as request-time, so
  // `next build` stops prerendering here instead of creating auth without secrets.
  const requestHeaders = await headers();
  return getAuth().api.getSession({ headers: requestHeaders });
}

/** The signed-in user. Others go to /login, and come back to `next` when it is given. */
export async function requireUser(next?: string) {
  const session = await getSession();
  if (!session) redirect(loginPath(next));
  return session.user;
}
