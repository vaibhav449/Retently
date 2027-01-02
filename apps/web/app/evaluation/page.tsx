import { ChevronDown, CircleCheck, CircleMinus } from "lucide-react";
import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { CalibrationChart, LogLossChart, SchedulerLegend } from "@/components/evaluation/charts";
import { PageHeader, PageShell } from "@/components/page";
import { Panel, PanelBody, PanelFoot, PanelHead, Stat } from "@/components/panel";
import {
  CONSTANT_KEY,
  type EvaluationGroup,
  evaluationReport as report,
  FAMILY,
  FSRS_KEY,
  groupTitle,
  model,
  ORACLE_KEY,
  SM2_KEY,
  verdict,
} from "@/lib/evaluation";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Evaluation · Retently" };

/** A real minus sign, not a hyphen, for negative numbers. */
const fixed = (n: number, digits = 3) => n.toFixed(digits).replace(/^-/, "−");
const pct = (n: number) => `${Math.round(n * 100)}%`;
const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" });

export default function EvaluationPage() {
  const { overall, byFamily, cohort } = report;
  const groups = [overall, ...byFamily];
  const fsrs = model(overall, FSRS_KEY);
  const sm2 = model(overall, SM2_KEY);
  const diff = overall.difference.logLoss;
  const headline = verdict(overall);
  const winsEverywhere =
    byFamily.length > 0 && byFamily.every((g) => verdict(g).fsrsVsSm2 === "better");

  return (
    <AppShell section="evaluation">
      <PageShell width="wide">
        <PageHeader
          title="Does the scheduler know what you’ll remember?"
          description="Before every answer, a scheduler predicts the chance it will be right. We replayed every answer of our simulated students through FSRS-6, the scheduler Retently uses, and through SM-2, the classic it replaces, and scored both predictions."
        />

        <Panel aria-labelledby="verdict">
          <PanelBody>
            <div className="flex flex-col gap-2 px-4 py-5 sm:py-6">
              <h2 id="verdict" className="text-2xl font-semibold text-balance">
                {headline.fsrsVsSm2 === "better"
                  ? "FSRS-6 predicts recall better than SM-2."
                  : headline.fsrsVsSm2 === "worse"
                    ? "SM-2 predicts recall better than FSRS-6."
                    : "FSRS-6 and SM-2 can’t be told apart on this data."}
              </h2>
              <p className="text-muted-foreground max-w-3xl text-sm leading-relaxed">
                Across {overall.answers.toLocaleString("en-IN")} answers, FSRS-6’s log loss is{" "}
                <strong className="text-foreground font-medium">{fixed(-diff.value)}</strong> lower
                (95% interval {fixed(-diff.high)} to {fixed(-diff.low)}, from resampling whole
                students {report.bootstrap.toLocaleString("en-IN")} times).
                {winsEverywhere &&
                  " It wins in every group of students, including the ones whose memory doesn’t follow FSRS’s own equations."}
              </p>
            </div>
            <dl className="bg-border grid grid-cols-2 gap-px border-t bg-clip-padding lg:grid-cols-4">
              <Stat
                label={<SeriesKey color="var(--viz-fsrs)">FSRS-6 log loss</SeriesKey>}
                value={fsrs ? fixed(fsrs.logLoss.value) : "—"}
                hint="Lower is better"
              />
              <Stat
                label={<SeriesKey color="var(--viz-sm2)">SM-2 log loss</SeriesKey>}
                value={sm2 ? fixed(sm2.logLoss.value) : "—"}
                hint="Lower is better"
              />
              <Stat
                label="Difference, 95% interval"
                value={fixed(diff.value)}
                hint={`${fixed(diff.low)} to ${fixed(diff.high)}`}
              />
              <Stat
                label="Simulated students"
                value={overall.students}
                hint={`${overall.answers.toLocaleString("en-IN")} answers scored`}
              />
            </dl>
          </PanelBody>
        </Panel>

        <Panel aria-labelledby="error">
          <PanelHead id="error" title="Prediction error, by group of students">
            <SchedulerLegend />
          </PanelHead>
          <PanelBody className="p-4 sm:p-6">
            <LogLossChart groups={groups} />
          </PanelBody>
          <PanelFoot>
            <p className="max-w-3xl py-1">
              Log loss punishes confident wrong predictions most: lower is better. Each line is the
              95% interval. The hollow rows set the range: always predicting the group’s average is
              the floor any model must beat, and the hidden truth the simulator used is the best any
              model could score.
            </p>
          </PanelFoot>
        </Panel>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1.1fr_1fr]">
          <Panel aria-labelledby="calibration">
            <PanelHead id="calibration" title="When it says 70%, are 70% right?" />
            <PanelBody className="p-4 sm:p-6">
              <CalibrationChart group={overall} />
            </PanelBody>
            <PanelFoot>
              <p className="py-1">
                All {overall.answers.toLocaleString("en-IN")} answers, grouped by the predicted
                chance of a correct answer. Points below the dashed line mean the model was too
                sure. Hover or tab to a point for its numbers.
              </p>
            </PanelFoot>
          </Panel>

          <Panel aria-labelledby="honest">
            <PanelHead id="honest" title="What this shows, and what it doesn’t" />
            <PanelBody>
              <ul className="divide-y text-sm leading-relaxed">
                {byFamily.map((group) => (
                  <FamilyFinding key={group.name} group={group} />
                ))}
                <Finding ok={false}>
                  <strong className="font-medium">
                    These are simulated students, not real ones.
                  </strong>{" "}
                  Each has a hidden memory model, so we know the true chance behind every answer.
                  Real students start using Retently in January 2027, and the same comparison will
                  run on their answers.
                </Finding>
                <Finding ok={false}>
                  <strong className="font-medium">FSRS-6 runs with its default parameters.</strong>{" "}
                  It has not yet learnt anything about each student. Fitting its parameters to each
                  student’s own history is the next step, and the hidden truth shows how much room
                  there is.
                </Finding>
              </ul>
            </PanelBody>
          </Panel>
        </div>

        <Panel aria-labelledby="method">
          <PanelHead id="method" title="How it was measured" />
          <PanelBody>
            <ol className="bg-border grid gap-px text-sm leading-relaxed md:grid-cols-2 xl:grid-cols-4">
              <Step n={1} title="Simulate">
                {cohort
                  ? `${cohort.students} students study for ${cohort.days} days (${day.format(new Date(cohort.firstDate))} – ${day.format(new Date(cohort.endDate))}), each with a hidden memory model: ${byFamily
                      .map((g) => `${g.students} ${FAMILY[g.name]?.short ?? g.name}`)
                      .join(", ")}.`
                  : "Synthetic students study with a hidden memory model each."}
              </Step>
              <Step n={2} title="Replay">
                Every answer, in time order, goes through FSRS-6 and through SM-2. Just before each
                answer, each model gives its chance of recall. First sightings of a question are
                skipped: no model has seen it yet.
              </Step>
              <Step n={3} title="Allow for guessing">
                A 4-option question can be guessed, so recall R becomes P(correct) = ¼ + ¾·R, for
                both models alike. SM-2 has no forecast of its own, so its interval gives one: R =
                0.9^(days since / interval).
              </Step>
              <Step n={4} title="Score">
                Log loss, AUC (how well right answers rank above wrong ones) and calibration error.
                The 95% intervals come from resampling whole students{" "}
                {report.bootstrap.toLocaleString("en-IN")} times.
              </Step>
            </ol>
          </PanelBody>
          <PanelFoot>
            <p className="py-1">
              Saved report from {day.format(new Date(report.generatedAt))}: schedulers{" "}
              {Object.values(report.schedulers).join(" and ")}, resampling seed “{report.seed}”
              {cohort &&
                `, cohort “${cohort.seed}” (${cohort.version}, config ${cohort.configHash})`}
              . Reproduce it with <code className="font-mono">npm run db:seed</code> and then{" "}
              <code className="font-mono">npm run eval:snapshot</code>.
            </p>
          </PanelFoot>
        </Panel>

        <Panel aria-labelledby="numbers">
          <details className="group flex flex-col gap-1">
            <summary
              id="numbers"
              className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-4 rounded-lg px-3 py-2 text-sm font-medium [&::-webkit-details-marker]:hidden"
            >
              All the numbers
              <ChevronDown
                aria-hidden
                className="text-muted-foreground size-4 transition-transform group-open:rotate-180"
              />
            </summary>
            <PanelBody className="flex flex-col gap-8 p-4 sm:p-6">
              {groups.map((group) => (
                <NumbersTable key={group.name} group={group} />
              ))}
            </PanelBody>
          </details>
        </Panel>
      </PageShell>
    </AppShell>
  );
}

/** A label with the chart's colour for that model beside it. */
function SeriesKey({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className="size-2 rounded-full" style={{ background: color }} />
      {children}
    </span>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="bg-background flex flex-col gap-1.5 p-4 sm:p-5">
      <h3 className="font-medium">
        <span className="text-muted-foreground me-2">{n}</span>
        {title}
      </h3>
      <p className="text-muted-foreground">{children}</p>
    </li>
  );
}

function Finding({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  const Icon = ok ? CircleCheck : CircleMinus;
  return (
    <li className="flex gap-3 p-4">
      <Icon
        aria-hidden
        className={cn("mt-0.5 size-4 shrink-0", ok ? "text-solid" : "text-muted-foreground")}
      />
      <span>{children}</span>
    </li>
  );
}

/** One group's result in words, from its numbers. */
function FamilyFinding({ group }: { group: EvaluationGroup }) {
  const v = verdict(group);
  const fsrs = model(group, FSRS_KEY);
  const constant = model(group, CONSTANT_KEY);
  if (!fsrs || !constant) return null;
  const versusSm2 =
    v.fsrsVsSm2 === "better"
      ? "FSRS-6 beats SM-2"
      : v.fsrsVsSm2 === "worse"
        ? "SM-2 beats FSRS-6"
        : "FSRS-6 and SM-2 tie";
  const versusConstant =
    v.fsrsVsConstant === "better"
      ? `and beats always guessing the average (${fixed(fsrs.logLoss.value)} against ${fixed(constant.logLoss.value)})`
      : `but does worse than always guessing the average (${fixed(fsrs.logLoss.value)} against ${fixed(constant.logLoss.value)})`;
  const gap =
    v.gapClosed === null || v.fsrsVsConstant === "worse"
      ? ""
      : ` It closes ${pct(Math.max(0, v.gapClosed))} of the gap between the average and the hidden truth.`;
  return (
    <Finding ok={v.fsrsVsSm2 === "better" && v.fsrsVsConstant === "better"}>
      <strong className="font-medium">{groupTitle(group)}:</strong> {versusSm2} {versusConstant}.
      {gap}
    </Finding>
  );
}

function NumbersTable({ group }: { group: EvaluationGroup }) {
  const rows = [FSRS_KEY, SM2_KEY, CONSTANT_KEY, ORACLE_KEY].flatMap((key) => {
    const m = model(group, key);
    return m ? [m] : [];
  });
  return (
    <div className="@container text-sm">
      <p id={`numbers-${group.name}`} className="mb-1 font-medium">
        {groupTitle(group)}{" "}
        <span className="text-muted-foreground font-normal">
          · {group.students} students, {group.answers.toLocaleString("en-IN")} answers,{" "}
          {pct(group.correctRate)} correct
        </span>
      </p>
      {/* On a phone the numbers scroll under the names, and fade out where they go on. */}
      <div className="overflow-x-auto @max-2xl:mask-r-from-[calc(100%-1.5rem)]">
        <div className="min-w-max @max-2xl:pe-6">
          <table
            aria-labelledby={`numbers-${group.name}`}
            className="w-full whitespace-nowrap [&_tr>*:first-child]:sticky [&_tr>*:first-child]:start-0 [&_tr>*:first-child]:bg-background"
          >
            <thead className="text-muted-foreground text-[0.8125rem]">
              <tr className="border-b">
                <th className="py-2 pe-6 text-start font-medium">Model</th>
                <th className="py-2 pe-6 text-start font-medium">Log loss [95%]</th>
                <th className="py-2 pe-6 text-start font-medium">AUC [95%]</th>
                <th className="py-2 pe-6 text-start font-medium">Calibration error</th>
                <th className="py-2 text-start font-medium">Brier</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {rows.map((m) => (
                <tr key={m.key} className="border-b last:border-0">
                  <th scope="row" className="py-2 pe-6 text-start font-medium">
                    {m.label}
                  </th>
                  <td className="py-2 pe-6">
                    {fixed(m.logLoss.value)} [{fixed(m.logLoss.low)}, {fixed(m.logLoss.high)}]
                  </td>
                  <td className="py-2 pe-6">
                    {fixed(m.auc.value)} [{fixed(m.auc.low)}, {fixed(m.auc.high)}]
                  </td>
                  <td className="py-2 pe-6">{fixed(m.rmseBins.value)}</td>
                  <td className="py-2">{fixed(m.brier)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="text-muted-foreground mt-2 text-xs tabular-nums">
        FSRS-6 − SM-2 log loss: {fixed(group.difference.logLoss.value, 4)} [
        {fixed(group.difference.logLoss.low, 4)}, {fixed(group.difference.logLoss.high, 4)}]
      </p>
    </div>
  );
}
