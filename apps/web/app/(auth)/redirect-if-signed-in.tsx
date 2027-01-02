import { redirect } from "next/navigation";
import { safeNextPath } from "@/lib/next-path";
import { getSession } from "@/lib/session";

/** Sends visitors who already have a valid session on to ?next=, or to the start page. */
export async function RedirectIfSignedIn({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (await getSession()) redirect(safeNextPath((await searchParams).next));
  return null;
}
