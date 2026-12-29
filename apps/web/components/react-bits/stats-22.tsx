"use client";

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { ActivityDay } from "@/lib/activity";

/**
 * A year of review activity as a calendar heatmap. Adapted from React Bits Pro `stats-22`
 * (year calendar heatmap with day tooltips): driven by real answers per day, in the Progress hue.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Lower bounds of each tone step, in answers a day. */
const STEPS = [0, 1, 10, 25, 45];
const TONES = [
  "var(--muted)",
  "color-mix(in oklab, var(--progress) 28%, var(--card))",
  "color-mix(in oklab, var(--progress) 52%, var(--card))",
  "color-mix(in oklab, var(--progress) 78%, var(--card))",
  "var(--progress)",
];

function parts(date: string) {
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  return { y, m, d, weekday: (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7 };
}

function label(day: ActivityDay) {
  const { m, d, weekday } = parts(day.date);
  const answers = day.count === 1 ? "1 answer" : `${day.count} answers`;
  return `${WEEKDAYS[weekday]} ${d} ${MONTHS[m - 1]}: ${day.count ? answers : "no reviews"}`;
}

export function ActivityHeatmap({ days }: { days: ActivityDay[] }) {
  const reduce = useReducedMotion();
  const [active, setActive] = useState<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const offset = days[0] ? parts(days[0].date).weekday : 0;
  const weeks = Math.ceil((days.length + offset) / 7);

  useEffect(() => {
    const node = scroller.current;
    if (node) node.scrollLeft = node.scrollWidth;
  }, []);

  const monthLabels: { name: string; week: number }[] = [];
  days.forEach((day, index) => {
    const { m, d } = parts(day.date);
    if (d === 1 || index === 0)
      monthLabels.push({ name: MONTHS[m - 1] ?? "", week: Math.floor((index + offset) / 7) });
  });
  const columns = `repeat(${weeks}, minmax(0, 1fr))`;
  const shown = active === null ? null : (days[active] ?? null);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-stretch [--gap:3px]">
        <div
          aria-hidden
          className="text-muted-foreground grid w-8 shrink-0 grid-rows-7 gap-y-(--gap) pt-6 text-[10px]"
        >
          {["Mon", "", "Wed", "", "Fri", "", ""].map((text, row) => (
            <span key={row} className="flex items-center leading-none">
              {text}
            </span>
          ))}
        </div>
        <div
          ref={scroller}
          className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <div className="min-w-[680px]">
            <div
              aria-hidden
              className="text-muted-foreground mb-1.5 grid h-4.5 gap-x-(--gap) text-[10px]"
              style={{ gridTemplateColumns: columns }}
            >
              {monthLabels.map((month) => (
                <span
                  key={`${month.name}-${month.week}`}
                  className="col-span-3 whitespace-nowrap"
                  style={{ gridColumnStart: month.week + 1 }}
                >
                  {month.name}
                </span>
              ))}
            </div>
            <motion.div
              role="img"
              aria-label={`Reviews per day over the last ${days.length} days`}
              className="grid grid-flow-col grid-rows-7 gap-(--gap)"
              style={{ gridTemplateColumns: columns }}
              initial="hidden"
              whileInView="shown"
              viewport={{ once: true, amount: 0.3 }}
              onPointerLeave={() => setActive(null)}
            >
              {Array.from({ length: offset }, (_, index) => (
                <span key={`pad-${index}`} />
              ))}
              {days.map((day, index) => {
                const step = STEPS.reduce((current, min, k) => (day.count >= min ? k : current), 0);
                const week = Math.floor((index + offset) / 7);
                return (
                  <motion.span
                    key={day.date}
                    title={label(day)}
                    onPointerEnter={() => setActive(index)}
                    className={
                      active === index
                        ? "ring-foreground aspect-square rounded-[3px] ring-2 ring-offset-1 ring-offset-(--card)"
                        : "aspect-square rounded-[3px]"
                    }
                    variants={{
                      hidden: { backgroundColor: TONES[0] },
                      shown: {
                        backgroundColor: TONES[step] ?? TONES[0],
                        transition: reduce
                          ? { duration: 0 }
                          : { duration: 0.4, delay: week * 0.012, ease: "easeOut" },
                      },
                    }}
                  />
                );
              })}
            </motion.div>
          </div>
        </div>
      </div>
      <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 pl-8 text-xs">
        <span aria-live="polite" className="text-foreground min-h-4 font-medium tabular-nums">
          {shown ? label(shown) : ""}
        </span>
        <span className="flex items-center gap-1.5">
          Less
          {TONES.map((tone) => (
            <span
              key={tone}
              aria-hidden
              className="size-3 rounded-[3px]"
              style={{ background: tone }}
            />
          ))}
          More
        </span>
      </div>
    </div>
  );
}

export default ActivityHeatmap;
