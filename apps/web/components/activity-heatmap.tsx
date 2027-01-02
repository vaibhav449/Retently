"use client";

import { useEffect, useRef } from "react";
import type { ActivityDay } from "@/lib/activity";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** The colour of a day, and the fewest answers that earn it. */
const LEVELS = [
  { from: 45, color: "var(--heat-4)" },
  { from: 25, color: "var(--heat-3)" },
  { from: 10, color: "var(--heat-2)" },
  { from: 1, color: "var(--heat-1)" },
  { from: 0, color: "var(--wash)" },
];

function parts(date: string) {
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  return { m, d, weekday: (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7 };
}

function label({ date, count }: ActivityDay) {
  const { m, d, weekday } = parts(date);
  const answers = count === 0 ? "no reviews" : count === 1 ? "1 answer" : `${count} answers`;
  return `${WEEKDAYS[weekday]} ${d} ${MONTHS[m - 1]}: ${answers}`;
}

/** Answers per day over the last year: a column a week, a row a weekday, today at the end. */
export function ActivityHeatmap({ days }: { days: ActivityDay[] }) {
  const scroller = useRef<HTMLDivElement>(null);
  const offset = days[0] ? parts(days[0].date).weekday : 0;
  const weeks = Math.ceil((days.length + offset) / 7);
  const columns = { gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` };
  const months = days.flatMap((day, index) => {
    const { m, d } = parts(day.date);
    const week = Math.floor((index + offset) / 7);
    // No room for a name over the last two weeks.
    return d === 1 && week <= weeks - 3 ? [{ name: MONTHS[m - 1], week }] : [];
  });

  // On a narrow screen the year scrolls; the newest weeks are the ones to see first.
  useEffect(() => {
    const node = scroller.current;
    if (node) node.scrollLeft = node.scrollWidth;
  }, []);

  return (
    <div className="flex flex-col gap-3">
      <div className="text-muted-foreground flex gap-2 text-[0.6875rem] leading-none">
        <div aria-hidden className="grid shrink-0 grid-rows-7 gap-[3px] pt-5">
          {WEEKDAYS.map((name, row) => (
            // No height of its own: a name taller than a day would push the rows out of step.
            <span key={name} className="flex h-0 items-center self-center">
              {row % 2 === 0 && row < 5 ? name : ""}
            </span>
          ))}
        </div>
        <div className="@container min-w-0 flex-1">
          <div
            ref={scroller}
            // Narrower than the year: it scrolls, and fades out where the older weeks go on.
            className="overflow-x-auto [scrollbar-width:none] @max-2xl:mask-l-from-[calc(100%-1.5rem)]"
          >
            <div className="min-w-[42rem]">
              <div aria-hidden className="grid h-5 gap-[3px]" style={columns}>
                {months.map((month) => (
                  <span
                    key={month.week}
                    className="col-span-3 whitespace-nowrap"
                    style={{ gridColumnStart: month.week + 1 }}
                  >
                    {month.name}
                  </span>
                ))}
              </div>
              <div
                role="img"
                aria-label={`Reviews per day over the last ${days.length} days`}
                className="grid grid-flow-col grid-rows-7 gap-[3px]"
                style={columns}
              >
                {days.map((day, index) => (
                  <span
                    key={day.date}
                    title={label(day)}
                    className="hover:outline-foreground aspect-square rounded-[3px] hover:outline-2"
                    style={{
                      background: LEVELS.find((level) => day.count >= level.from)?.color,
                      gridRowStart: index === 0 ? offset + 1 : undefined,
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      <p className="text-muted-foreground flex items-center justify-end gap-1 text-xs">
        <span className="me-1">Fewer answers</span>
        {LEVELS.toReversed().map((level) => (
          <span
            key={level.from}
            aria-hidden
            className="size-2.5 rounded-[3px]"
            style={{ background: level.color }}
          />
        ))}
        <span className="ms-1">More</span>
      </p>
    </div>
  );
}
