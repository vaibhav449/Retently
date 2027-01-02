import type { ReactNode } from "react";
import { Disclosure, PanelBody, PanelFoot } from "@/components/panel";
import { cn } from "@/lib/utils";

/** What fades if nothing more is studied, and what the plan keeps (packages/docs/ui-design.md). */
const SERIES = { now: "bg-fading", plan: "bg-solid" } as const;

const BUCKET_LABELS = Array.from({ length: 10 }, (_, i) => `${i * 10}–${(i + 1) * 10}%`);

/** A bar's height: its share of the tallest, with a 2 px sliver for any non-zero value. */
function barHeight(value: number, max: number): string {
  if (value <= 0 || max <= 0) return "0px";
  return `max(2px, ${(100 * value) / max}%)`;
}

function Swatch({ series, label }: { series: keyof typeof SERIES; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden className={cn("size-2.5 rounded-[2px]", SERIES[series])} />
      {label}
    </span>
  );
}

/**
 * The R_exam histogram, as things stand vs with the plan (07 §7): 10 buckets of predicted recall
 * on exam day, two bars each.
 */
export function RecallHistogram({
  now,
  withPlan,
  targetPct,
}: {
  now: readonly number[];
  withPlan: readonly number[];
  targetPct: number;
}) {
  const max = Math.max(1, ...now, ...withPlan);
  return (
    <>
      <PanelBody className="flex flex-col gap-3 p-4 sm:p-5">
        <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-[0.8125rem]">
          <Swatch series="now" label="If you study nothing more" />
          <Swatch series="plan" label="With the plan" />
        </div>
        <div aria-hidden className="flex h-40 items-end gap-1 border-b">
          {BUCKET_LABELS.map((label, i) => {
            const a = now[i] ?? 0;
            const b = withPlan[i] ?? 0;
            return (
              <div key={label} className="flex h-full flex-1 items-end justify-center gap-[2px]">
                <Bar
                  title={`${label} recall, if you study nothing more: ${a}`}
                  className={cn("max-w-4", SERIES.now)}
                  height={barHeight(a, max)}
                />
                <Bar
                  title={`${label} recall, with the plan: ${b}`}
                  className={cn("max-w-4", SERIES.plan)}
                  height={barHeight(b, max)}
                />
              </div>
            );
          })}
        </div>
        <Axis>
          <span>0% recall</span>
          <span>50%</span>
          <span>100%</span>
        </Axis>
        <AsTable heads={["Predicted recall", "If you study nothing more", "With the plan"]}>
          {BUCKET_LABELS.map((label, i) => [label, now[i] ?? 0, withPlan[i] ?? 0])}
        </AsTable>
      </PanelBody>
      <PanelFoot>
        Questions by predicted recall on exam day. At target means {targetPct}% or more.
      </PanelFoot>
    </>
  );
}

/** The daily plan (07 §7): reviews on each study day, today first. */
export function DailyPlanBars({
  perDay,
  dayLabels,
}: {
  perDay: readonly number[];
  /** One per day: "Thu 19 Nov". */
  dayLabels: readonly string[];
}) {
  const max = Math.max(1, ...perDay);
  const peak = Math.max(0, ...perDay);
  const total = perDay.reduce((sum, n) => sum + n, 0);
  return (
    <>
      <PanelBody className="flex flex-col gap-3 p-4 sm:p-5">
        <ol aria-label="Reviews per day" className="flex h-46 items-end gap-[2px] border-b">
          {perDay.map((count, i) => {
            const label = `${dayLabels[i] ?? `Day ${i + 1}`}: ${count} reviews`;
            return (
              <li
                key={dayLabels[i] ?? i}
                className="flex h-full min-w-0 flex-1 items-end justify-center"
                title={label}
              >
                <span className="sr-only">{label}</span>
                <Bar className="bg-foreground/80 max-w-6" height={barHeight(count, max)} />
              </li>
            );
          })}
        </ol>
        <Axis>
          <span>{dayLabels[0] ?? ""}</span>
          {perDay.length > 1 && <span>{dayLabels.at(-1) ?? ""}</span>}
        </Axis>
        <AsTable heads={["Day", "Reviews"]}>
          {perDay.map((count, i) => [dayLabels[i] ?? `Day ${i + 1}`, count])}
        </AsTable>
      </PanelBody>
      <PanelFoot>
        {total} reviews over {perDay.length} {perDay.length === 1 ? "day" : "days"}; at most {peak}{" "}
        in a day.
      </PanelFoot>
    </>
  );
}

function Bar({ title, className, height }: { title?: string; className: string; height: string }) {
  return (
    <span
      aria-hidden
      title={title}
      className={cn("w-full rounded-t-[4px]", className)}
      style={{ height }}
    />
  );
}

function Axis({ children }: { children: ReactNode }) {
  return (
    <div aria-hidden className="text-muted-foreground -mt-1 flex justify-between text-[0.8125rem]">
      {children}
    </div>
  );
}

/** The chart's numbers, one click away. The first cell of a row is its name. */
function AsTable({ heads, children: rows }: { heads: string[]; children: (string | number)[][] }) {
  return (
    <Disclosure label="Show as a table" className="text-[0.8125rem]">
      <table className="mt-2 w-full text-start tabular-nums">
        <thead>
          <tr className="border-b">
            {heads.map((head) => (
              <th key={head} className="py-1.5 pe-3 text-start font-medium">
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, ...values]) => (
            <tr key={name} className="border-b last:border-0">
              <td className="py-1.5 pe-3">{name}</td>
              {values.map((value, i) => (
                <td key={heads[i + 1]} className="py-1.5 pe-3">
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Disclosure>
  );
}
