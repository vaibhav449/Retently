"use client";

import { useEffect, useEffectEvent } from "react";
import { subscribe } from "@/lib/events";

/**
 * Calls `reload` when something about the duel changed (any duel when `duelId` is null). The
 * socket is only the fast way: `reload` also runs every `everyMs`, and when the student comes back
 * to the tab, so a lost event never leaves a page stuck.
 */
export function useDuelUpdates(
  duelId: string | null,
  reload: () => void,
  everyMs: number | null,
): void {
  const run = useEffectEvent(reload);

  useEffect(
    () =>
      subscribe("duel.updated", ({ payload }) => {
        if (duelId === null || payload.duel_id === duelId) run();
      }),
    [duelId],
  );

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") run();
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = everyMs === null ? null : setInterval(onVisible, everyMs);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      if (timer !== null) clearInterval(timer);
    };
  }, [everyMs]);
}
