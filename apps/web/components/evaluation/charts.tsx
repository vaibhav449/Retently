import {
  CONSTANT_KEY,
  type EvaluationGroup,
  FSRS_KEY,
  groupTitle,
  type ModelScore,
  ORACLE_KEY,
  SM2_KEY,
} from "@/lib/evaluation";
import { ChartTooltip } from "./chart-tooltip";

/** Each model's colour role (globals.css --viz-*): the two schedulers by identity, refs in grey. */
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
  for (let t = Math.floor(low / step) * step; t <= high + 1e-9; t += step) {
    out.push(Math.round(t * 100) / 100);
  }
  return out;
}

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

  // Wide enough that a full-width card scales the text close to 1:1.
  const width = 1080;
  const left = 220;
  const right = 96;
  const rowHeight = 28;
  const titleHeight = 30;
  const panelGap = 18;
  const axisHeight = 34;
  const x = (v: number) => left + ((v - min) / (max - min)) * (width - left - right);

  const sized = groups.map((group) => {
    const rows = ordered(group);
    return { group, rows, height: titleHeight + rows.length * rowHeight };
  });
  // Each panel's top: the heights (and gaps) of the panels above it.
  const panels = sized.map((panel, index) => ({
    ...panel,
    top: sized.slice(0, index).reduce((sum, p) => sum + p.height + panelGap, 0),
  }));
  const plotHeight = sized.reduce((sum, p) => sum + p.height + panelGap, 0);
  const height = plotHeight + axisHeight;

  return (
    <ChartTooltip>
      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full min-w-[46rem]"
          role="img"
          aria-label="Log loss of each model with its 95% interval, per student group. Lower is better."
        >
          {axis.map((t) => (
            <line
              key={t}
              x1={x(t)}
              x2={x(t)}
              y1={0}
              y2={plotHeight - panelGap}
              className="stroke-border"
              strokeWidth={1}
            />
          ))}
          {panels.map(({ group, rows, top }) => {
            return (
              <g key={group.name} transform={`translate(0 ${top})`}>
                <text x={0} y={18} className="fill-foreground text-[13px] font-semibold">
                  {groupTitle(group)}
                </text>
                <text
                  x={width}
                  y={18}
                  textAnchor="end"
                  className="fill-muted-foreground text-[12px] tabular-nums"
                >
                  {group.students} students · {group.answers.toLocaleString("en-IN")} answers
                </text>
                {rows.map((m, row) => (
                  <LogLossRow
                    key={m.key}
                    model={m}
                    group={group}
                    y={titleHeight + row * rowHeight + rowHeight / 2}
                    x={x}
                    width={width}
                    rowHeight={rowHeight}
                  />
                ))}
              </g>
            );
          })}
          <g transform={`translate(0 ${plotHeight - panelGap + 6})`}>
            {axis.map((t) => (
              <text
                key={t}
                x={x(t)}
                y={14}
                textAnchor="middle"
                className="fill-muted-foreground text-[12px] tabular-nums"
              >
                {fixed(t, 1)}
              </text>
            ))}
            <text x={left} y={32} className="fill-muted-foreground text-[12px]">
              ← lower log loss is better
            </text>
          </g>
        </svg>
      </div>
    </ChartTooltip>
  );
}

function LogLossRow({
  model: m,
  group,
  y,
  x,
  width,
  rowHeight,
}: {
  model: ModelScore;
  group: EvaluationGroup;
  y: number;
  x: (v: number) => number;
  width: number;
  rowHeight: number;
}) {
  const color = COLOR[m.key] ?? "var(--viz-reference)";
  const scheduler = m.key === FSRS_KEY || m.key === SM2_KEY;
  const { value, low, high } = m.logLoss;
  return (
    <g
      tabIndex={0}
      data-tip-value={`${fixed(value)}  [${fixed(low)} – ${fixed(high)}]`}
      data-tip-label={`${m.label} · ${groupTitle(group)}`}
      aria-label={`${m.label}: log loss ${fixed(value)}, 95% interval ${fixed(low)} to ${fixed(high)}`}
      className="group outline-none"
    >
      <rect
        x={0}
        y={y - rowHeight / 2}
        width={width}
        height={rowHeight}
        className="group-hover:fill-muted group-focus-visible:fill-muted fill-transparent"
        rx={6}
      />
      <text
        x={12}
        y={y + 4}
        className={
          scheduler
            ? "fill-foreground text-[13px] font-medium"
            : "fill-muted-foreground text-[13px]"
        }
      >
        {m.label}
      </text>
      <line
        x1={x(low)}
        x2={x(high)}
        y1={y}
        y2={y}
        style={{ stroke: color }}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <circle
        cx={x(value)}
        cy={y}
        r={scheduler ? 5.5 : 4.5}
        style={{ fill: color }}
        className="stroke-card"
        strokeWidth={2}
      />
      {scheduler && (
        <text x={x(high) + 8} y={y + 4} className="fill-foreground text-[12px] tabular-nums">
          {fixed(value)}
        </text>
      )}
    </g>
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
        className="mx-auto h-auto w-full max-w-[30rem]"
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
                    className="stroke-card group-hover:stroke-foreground group-focus-visible:stroke-foreground"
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

/** Line keys for the two schedulers, mirroring the marks. */
export function SchedulerLegend() {
  return (
    <ul className="text-muted-foreground flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {[
        { label: "FSRS-6 (Retently’s scheduler)", color: "var(--viz-fsrs)" },
        { label: "SM-2 (1987 baseline)", color: "var(--viz-sm2)" },
        { label: "Reference models", color: "var(--viz-reference)" },
      ].map((item) => (
        <li key={item.label} className="flex items-center gap-2">
          <span aria-hidden className="h-0.5 w-4 rounded-full" style={{ background: item.color }} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}
