"use client";

import { useRouter } from "next/navigation";
import { useDuelUpdates } from "./use-duel-updates";

/** Keeps a server-rendered list of duels fresh. Shows nothing. */
export function RefreshOnDuelUpdates() {
  const router = useRouter();
  useDuelUpdates(null, () => router.refresh(), 60_000);
  return null;
}
