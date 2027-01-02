"use client";

import { useSyncExternalStore } from "react";

const DAY_AND_TIME: Intl.DateTimeFormatOptions = {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
};
const TIME: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };

const never = () => () => undefined;

/** A moment in the reader's own time zone, which only the browser knows: empty until it runs. */
export function LocalTime({ iso, short = false }: { iso: string; short?: boolean }) {
  const inBrowser = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  const format = new Intl.DateTimeFormat(undefined, short ? TIME : DAY_AND_TIME);
  return <time dateTime={iso}>{inBrowser ? format.format(new Date(iso)) : ""}</time>;
}
