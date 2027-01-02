import {
  CONSTANT_KEY,
  type EvaluationGroup,
  FSRS_KEY,
  groupTitle,
  type ModelScore,
  ORACLE_KEY,
  SM2_KEY,
} from "@/lib/evaluation";
import { cn } from "@/lib/utils";
import { ChartTooltip } from "./chart-tooltip";

/** Each model's colour role (globals.css --viz-*): ours in green, SM-2 in grey, references hollow. */
const COLOR: Record<string, string> = {
  [FSRS_KEY]: "var(--viz-fsrs)",
  [SM2_KEY]: "var(--viz-sm2)",
  [CONSTANT_KEY]: "var(--viz-reference)",
  [ORACLE_KEY]: "var(--viz-reference)",
};

/** Row order: the two schedulers, then the floor and the ceiling. */
const ORDER = [FSRS_KEY, SM2_KEY, CONSTANT_KEY, ORACLE_KEY];

const ordered = (group: EvaluationGroup) =>
  ORDER.flatMap((key) => group.models.filter((m) => m.key === key));

const fixed = (n: number, digits = 3) => n.toFixed(digits).replace(/^-/, "−");
const pct = (n: number) => `${Math.round(n * 100)}%`;

/** Ticks every `step` covering [low, high], snapped outwards. */
function ticks(low: number, high: number, step: number): number[] {
  const out: number[] = [];
  for (let t = Math.floor(low / step) * step; t < high + step - 1e-9; t += step) {
    out.push(Math.round(t * 100) / 100);
  }
  return out;
}

/** A row of the log loss chart: name, value and plot side by side, or the plot below on a phone. */
const ROW =
  "-mx-2 grid grid-cols-[1fr_auto] items-center gap-x-4 px-2 @2xl:grid-cols-[10.5rem_2.5rem_1fr]";
const PLOT = "relative mx-3 @max-2xl:col-span-2 @2xl:col-start-3";

/**
 * Log loss with its 95% interval for every model, one panel per student group, on one shared
 * axis so the panels compare honestly. A dot-and-whisker, not bars: log loss has no meaningful
 * zero to grow from here, and the interval is the point.
 */
export function LogLossChart({ groups }: { groups: EvaluationGroup[] }) {
  const lows = groups.flatMap((g) => g.models.map((m) => m.logLoss.low));
  const highs = groups.flatMap((g) => g.models.map((m) => m.logLoss.high));
  const axis = ticks(Math.min(...lows), Math.max(...highs), 0.2);
  const [min, max] = [axis[0] ?? 0, axis[axis.length - 1] ?? 1];
  const at = (v: number) => (100 * (v - min)) / (max - min);

  return (
    <ChartTooltip>
      <div
        role="group"
        aria-label="Log loss of each model with its 95% interval, per student group. Lower is better."
        className="@container text-[0.8125rem]"
      >
        {groups.map((group) => (
          <section key={group.name} className="mb-5 last-of-type:mb-1.5">
            <h3 className="mb-1 flex flex-wrap items-baseline justify-between gap-x-4">
              <span className="font-medium">{groupTitle(group)}</span>
              <span className="text-muted-foreground text-xs tabular-nums">
                {group.students} students · {group.answers.toLocaleString("en-IN")} answers
              </span>
            </h3>
            <ul>
              {ordered(group).map((m) => (
                <LogLossRow key={m.key} model={m} group={group} axis={axis} at={at} />
              ))}
            </ul>
          </section>
        ))}
        <div aria-hidden className={cn(ROW, "text-muted-foreground text-xs")}>
          <div className={cn(PLOT, "h-10")}>
            {axis.map((t) => (
              <span
                key={t}
                className="absolute top-0 -translate-x-1/2 tabular-nums"
                style={{ left: `${at(t)}%` }}
              >
                {fixed(t, 1)}
              </span>
            ))}
            <span className="absolute bottom-0 start-0">← lower log loss is better</span>
          </div>
        </div>
      </div>
    </ChartTooltip>
  );
}

function LogLossRow({
  model: m,
  group,
  axis,
  at,
}: {
  model: ModelScore;
  group: EvaluationGroup;
  axis: number[];
  /** Where a value sits on the axis, in percent of its length. */
  at: (v: number) => number;
}) {
  const color = COLOR[m.key] ?? "var(--viz-reference)";
  const scheduler = m.key === FSRS_KEY || m.key === SM2_KEY;
  const { value, low, high } = m.logLoss;
  return (
    <li
      tabIndex={0}
      data-tip-value={`${fixed(value)}  [${fixed(low)} – ${fixed(high)}]`}
      data-tip-label={`${m.label} · ${groupTitle(group)}`}
      aria-label={`${m.label}: log loss ${fixed(value)}, 95% interval ${fixed(low)} to ${fixed(high)}`}
      className={cn(
        ROW,
        "hover:bg-muted focus-visible:bg-muted rounded-md outline-none @max-2xl:py-1",
        !scheduler && "text-muted-foreground",
      )}
    >
      <span>{m.label}</span>
      <span className={cn("text-end tabular-nums", scheduler && "font-medium")}>
        {fixed(value)}
      </span>
      <span className={cn(PLOT, "h-5 @2xl:h-7")}>
        {axis.map((t) => (
          <span
            key={t}
            className="bg-border absolute inset-y-0 w-px"
            style={{ left: `${at(t)}%` }}
          />
        ))}
        <span
          className="absolute top-1/2 h-0.5 -translate-y-1/2 rounded-full"
          style={{ left: `${at(low)}%`, width: `${at(high) - at(low)}%`, background: color }}
        />
        <span
          className={cn(
            "absolute top-1/2 size-2.5 -translate-1/2 rounded-full",
            !scheduler && "bg-background border-2",
          )}
          style={{
            left: `${at(value)}%`,
            ...(scheduler ? { background: color } : { borderColor: color }),
          }}
        />
      </span>
    </li>
  );
}

/**
 * Reliability diagram: answers grouped by what the model predicted, against how many of them
 * were right. On the dashed diagonal, "70% likely" means 70% right. Below it, the model is
 * overconfident. Empty bins are left out by the report.
 */
export function CalibrationChart({ group }: { group: EvaluationGroup }) {
  const series = [FSRS_KEY, SM2_KEY].flatMap((key) => group.models.filter((m) => m.key === key));
  const size = 420;
  const margin = { top: 14, right: 70, bottom: 44, left: 52 };
  const inner = size - margin.left - margin.right;
  const plotH = size - margin.top - margin.bottom;
  const x = (v: number) => margin.left + v * inner;
  const y = (v: number) => margin.top + (1 - v) * plotH;
  const grid = [0, 0.25, 0.5, 0.75, 1];

  return (
    <ChartTooltip>
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="mx-auto h-auto w-full max-w-[26.25rem]"
        role="img"
        aria-label="Predicted chance of a correct answer against the share actually correct, for FSRS-6 and SM-2."
      >
        {grid.map((t) => (
          <g key={t}>
            <line
              x1={x(0)}
              x2={x(1)}
              y1={y(t)}
              y2={y(t)}
              className="stroke-border"
              strokeWidth={1}
            />
            <line
              x1={x(t)}
              x2={x(t)}
              y1={y(0)}
              y2={y(1)}
              className="stroke-border"
              strokeWidth={1}
            />
            <text
              x={x(t)}
              y={y(0) + 18}
              textAnchor="middle"
              className="fill-muted-foreground text-[12px] tabular-nums"
            >
              {pct(t)}
            </text>
            <text
              x={x(0) - 8}
              y={y(t) + 4}
              textAnchor="end"
              className="fill-muted-foreground text-[12px] tabular-nums"
            >
              {pct(t)}
            </text>
          </g>
        ))}
        <line
          x1={x(0)}
          y1={y(0)}
          x2={x(1)}
          y2={y(1)}
          className="stroke-muted-foreground"
          strokeWidth={1.5}
          strokeDasharray="5 5"
        />
        <text
          x={x(0.5)}
          y={y(0.5) - 10}
          textAnchor="middle"
          transform={`rotate(-${(Math.atan2(plotH, inner) * 180) / Math.PI} ${x(0.5)} ${y(0.5) - 10})`}
          className="fill-muted-foreground text-[11px]"
        >
          perfect calibration
        </text>
        <text
          x={x(0.5)}
          y={size - 6}
          textAnchor="middle"
          className="fill-muted-foreground text-[12px]"
        >
          predicted chance of a correct answer
        </text>
        <text
          transform={`translate(14 ${y(0.5)}) rotate(-90)`}
          textAnchor="middle"
          className="fill-muted-foreground text-[12px]"
        >
          share actually correct
        </text>

        {series.map((m) => {
          const color = COLOR[m.key];
          const bins = m.reliability.filter((b) => b.count > 0);
          const last = bins[bins.length - 1];
          return (
            <g key={m.key}>
              <polyline
                points={bins.map((b) => `${x(b.predicted)},${y(b.observed)}`).join(" ")}
                fill="none"
                style={{ stroke: color }}
                strokeWidth={2}
                strokeLinejoin="round"
              />
              {bins.map((b) => (
                <g
                  key={b.from}
                  tabIndex={0}
                  className="group outline-none"
                  data-tip-value={`${pct(b.observed)} right`}
                  data-tip-label={`${m.label} predicted ${pct(b.predicted)} · ${b.count.toLocaleString("en-IN")} answers`}
                  aria-label={`${m.label}: predicted ${pct(b.predicted)}, ${pct(b.observed)} right, ${b.count} answers`}
                >
                  <circle
                    cx={x(b.predicted)}
                    cy={y(b.observed)}
                    r={12}
                    className="fill-transparent"
                  />
                  <circle
                    cx={x(b.predicted)}
                    cy={y(b.observed)}
                    r={4.5}
                    style={{ fill: color }}
                    className="stroke-background group-hover:stroke-foreground group-focus-visible:stroke-foreground"
                    strokeWidth={2}
                  />
                </g>
              ))}
              {last && (
                <text
                  x={x(last.predicted) + 9}
                  y={y(last.observed) + 4}
                  className="fill-foreground text-[12px] font-medium"
                >
                  {m.key === FSRS_KEY ? "FSRS-6" : "SM-2"}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </ChartTooltip>
  );
}

/** Keys for the marks: the two schedulers filled, the references hollow. */
export function SchedulerLegend() {
  return (
    <ul className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-[0.8125rem]">
      {[
        { label: "FSRS-6 (Retently’s scheduler)", style: { background: "var(--viz-fsrs)" } },
        { label: "SM-2 (1987 baseline)", style: { background: "var(--viz-sm2)" } },
        { label: "Reference models", style: { border: "2px solid var(--viz-reference)" } },
      ].map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-full" style={item.style} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}
