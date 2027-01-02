import { addDays, daysBetween, fsrs6Recall, fsrs6V1 } from "@repo/scheduler";
import type { ReactNode } from "react";
import { Panel, PanelBody, PanelFoot, PanelHead } from "@/components/panel";
import { cn } from "@/lib/utils";

const DAYS = 90;
const START = new Date(0);
/** The lowest chance on the chart. */
const FLOOR = 0.5;

type Point = [day: number, chance: number];

const steps = (from: number, to: number, chance: (day: number) => number): Point[] =>
  Array.from({ length: 31 }, (_, step) => {
    const day = from + ((to - from) * step) / 30;
    return [day, chance(day)];
  });

/** One answer over three months under the app's own scheduler, reviewed each time it is due. */
function simulate() {
  const kept: Point[] = [];
  const reviews: number[] = [];
  let state = fsrs6V1.next(fsrs6V1.initial(), 3, START);
  const learned = fsrs6V1.stabilityDays(state);
  for (let day = 0; day < DAYS;) {
    const now = state;
    const due = now.due_at === null ? DAYS : daysBetween(new Date(now.due_at), START);
    kept.push(
      ...steps(day, Math.min(due, DAYS), (d) => fsrs6V1.retrievability(now, addDays(START, d))),
    );
    if (due < DAYS) {
      reviews.push(due);
      state = fsrs6V1.next(now, 3, addDays(START, due));
    }
    day = due;
  }
  return { kept, reviews, once: steps(0, DAYS, (day) => fsrs6Recall(day, learned)) };
}

const { kept, reviews, once } = simulate();

const left = (day: number) => `${(day / DAYS) * 100}%`;
const top = (chance: number) => `${((1 - chance) / (1 - FLOOR)) * 100}%`;
const percent = (chance: number) => `${Math.round(chance * 100)}%`;
const path = (points: Point[]) =>
  points
    .map(([day, chance], i) => `${i === 0 ? "M" : "L"}${day.toFixed(2)} ${(1 - chance).toFixed(4)}`)
    .join("");
const last = (points: Point[]) => points[points.length - 1]?.[1] ?? 0;

/** What the app is for, drawn from its own memory model: the sign-in pages' one picture. */
export function ForgettingCurve({ className }: { className?: string }) {
  const withReviews = percent(last(kept));
  const without = percent(last(once));
  return (
    <Panel className={className}>
      <PanelHead title="The chance you still know an answer" />
      <PanelBody className="p-5">
        <div
          role="img"
          aria-label={`The chance that you still know an answer over three months. Reviewed on day ${reviews.join(", ")}, it is ${withReviews} at the end. Never reviewed, it falls to ${without}.`}
          className="text-muted-foreground text-xs"
        >
          <div className="relative ms-10 mt-5 mb-7 h-56">
            {[1, 0.9, 0.8, 0.7, 0.6, FLOOR].map((chance) => (
              <div
                key={chance}
                className={cn(
                  "absolute inset-x-0 border-t",
                  chance === 0.9 && "border-foreground/45 border-dashed",
                )}
                style={{ top: top(chance) }}
              >
                <span className="absolute end-full -translate-y-1/2 pe-2.5 tabular-nums">
                  {percent(chance)}
                </span>
              </div>
            ))}
            {[0, 30, 60, 90].map((day) => (
              <span
                key={day}
                className={cn(
                  "absolute top-full pt-2 whitespace-nowrap",
                  day === DAYS ? "-translate-x-full" : day > 0 && "-translate-x-1/2",
                )}
                style={{ left: left(day) }}
              >
                {day === 0 ? "Today" : `Day ${day}`}
              </span>
            ))}
            <div className="animate-draw absolute inset-0 motion-reduce:animate-none">
              <svg
                aria-hidden
                viewBox={`0 0 ${DAYS} ${1 - FLOOR}`}
                preserveAspectRatio="none"
                fill="none"
                strokeWidth={2}
                strokeLinejoin="round"
                className="absolute inset-0 size-full overflow-visible"
              >
                <path d={path(once)} className="stroke-fresh" vectorEffect="non-scaling-stroke" />
                <path d={path(kept)} className="stroke-solid" vectorEffect="non-scaling-stroke" />
              </svg>
              {reviews.map((day) => (
                <span
                  key={day}
                  className="bg-solid ring-background absolute top-0 size-2.5 -translate-1/2 rounded-full ring-2"
                  style={{ left: left(day) }}
                />
              ))}
              <LineLabel chance={0.86}>Reviewed when it reaches 90%</LineLabel>
              <LineLabel chance={last(once) + 0.06}>Never reviewed</LineLabel>
            </div>
          </div>
        </div>
      </PanelBody>
      <PanelFoot>
        Our memory model&apos;s estimate: {withReviews} after three months, instead of {without}.
      </PanelFoot>
    </Panel>
  );
}

/** The name of a line, at its right end. */
function LineLabel({ chance, children }: { chance: number; children: ReactNode }) {
  return (
    <span
      className="text-foreground absolute end-0 -translate-y-1/2 text-[0.8125rem] font-medium"
      style={{ top: top(chance) }}
    >
      {children}
    </span>
  );
}
