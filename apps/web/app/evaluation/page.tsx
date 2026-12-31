import { CircleCheck, CircleMinus, FlaskConical, Scale, Sigma, Users } from "lucide-react";
import type { Metadata } from "next";
import { AppHeader } from "@/components/app-header";
import { CalibrationChart, LogLossChart, SchedulerLegend } from "@/components/evaluation/charts";
import { PageHeader, PageShell } from "@/components/page";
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
import { hue } from "@/lib/sections";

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
    <>
      <AppHeader />
      <PageShell width="wide">
        <PageHeader
          section="evaluation"
          title="Does the scheduler know what you’ll remember?"
          description="Before every answer, a scheduler predicts the chance it will be right. We replayed every answer of our simulated students through FSRS-6, the scheduler Retently uses, and through SM-2, the classic it replaces, and scored both predictions."
        />

        <section
          aria-labelledby="verdict"
          className="study-panel relative flex flex-col gap-4 overflow-hidden"
        >
          <span aria-hidden className="bg-evaluation absolute inset-y-0 left-0 w-1" />
          <h2 id="verdict" className="font-display text-2xl font-bold sm:text-3xl">
            {headline.fsrsVsSm2 === "better"
              ? "FSRS-6 predicts recall better than SM-2."
              : headline.fsrsVsSm2 === "worse"
                ? "SM-2 predicts recall better than FSRS-6."
                : "FSRS-6 and SM-2 can’t be told apart on this data."}
          </h2>
          <p className="text-muted-foreground max-w-3xl leading-relaxed">
            Across {overall.answers.toLocaleString("en-IN")} answers, FSRS-6’s log loss is{" "}
            <strong className="text-foreground tabular-nums">{fixed(-diff.value)}</strong> lower
            (95% interval {fixed(-diff.high)} to {fixed(-diff.low)}, from resampling whole students{" "}
            {report.bootstrap.toLocaleString("en-IN")} times).
            {winsEverywhere &&
              " It wins in every group of students, including the ones whose memory doesn’t follow FSRS’s own equations."}
          </p>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat
              icon={FlaskConical}
              color="var(--viz-fsrs)"
              label="FSRS-6 log loss"
              value={fsrs ? fixed(fsrs.logLoss.value) : "—"}
            />
            <Stat
              icon={Scale}
              color="var(--viz-sm2)"
              label="SM-2 log loss"
              value={sm2 ? fixed(sm2.logLoss.value) : "—"}
            />
            <Stat
              icon={Sigma}
              color="var(--evaluation)"
              label="Difference, 95% interval"
              value={`${fixed(diff.value)}`}
              detail={`${fixed(diff.low)} to ${fixed(diff.high)}`}
            />
            <Stat
              icon={Users}
              color="var(--viz-reference)"
              label="Simulated students"
              value={String(overall.students)}
              detail={`${overall.answers.toLocaleString("en-IN")} answers scored`}
            />
          </dl>
        </section>

        <section aria-labelledby="error" className="study-panel flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="error" className="font-display text-xl font-bold">
              Prediction error, by group of students
            </h2>
            <p className="text-muted-foreground max-w-3xl text-sm leading-relaxed">
              Log loss punishes confident wrong predictions most: lower is better. Each line is the
              95% interval. The grey rows set the range: always predicting the group’s average is
              the floor any model must beat, and the hidden truth the simulator used is the best any
              model could score.
            </p>
          </div>
          <SchedulerLegend />
          <LogLossChart groups={groups} />
        </section>

        <div className="grid items-start gap-4 lg:grid-cols-[1.1fr_1fr]">
          <section aria-labelledby="calibration" className="study-panel flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <h2 id="calibration" className="font-display text-xl font-bold">
                When it says 70%, are 70% right?
              </h2>
              <p className="text-muted-foreground text-sm leading-relaxed">
                All {overall.answers.toLocaleString("en-IN")} answers, grouped by the predicted
                chance of a correct answer. Points below the dashed line mean the model was too
                sure. Hover or tab to a point for its numbers.
              </p>
            </div>
            <CalibrationChart group={overall} />
          </section>

          <section aria-labelledby="honest" className="study-panel flex flex-col gap-3">
            <h2 id="honest" className="font-display text-xl font-bold">
              What this shows, and what it doesn’t
            </h2>
            <ul className="flex flex-col gap-3 text-sm leading-relaxed">
              {byFamily.map((group) => (
                <FamilyFinding key={group.name} group={group} />
              ))}
              <Finding ok={false}>
                <strong>These are simulated students, not real ones.</strong> Each has a hidden
                memory model, so we know the true chance behind every answer. Real students start
                using Retently in January 2027, and the same comparison will run on their answers.
              </Finding>
              <Finding ok={false}>
                <strong>FSRS-6 runs with its default parameters.</strong> It has not yet learnt
                anything about each student. Fitting its parameters to each student’s own history is
                the next step, and the hidden truth shows how much room there is.
              </Finding>
            </ul>
          </section>
        </div>

        <section aria-labelledby="method" className="study-panel flex flex-col gap-4">
          <h2 id="method" className="font-display text-xl font-bold">
            How it was measured
          </h2>
          <ol className="grid gap-4 text-sm leading-relaxed md:grid-cols-2 xl:grid-cols-4">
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
              A 4-option question can be guessed, so recall R becomes P(correct) = ¼ + ¾·R, for both
              models alike. SM-2 has no forecast of its own, so its interval gives one: R =
              0.9^(days since / interval).
            </Step>
            <Step n={4} title="Score">
              Log loss, AUC (how well right answers rank above wrong ones) and calibration error.
              The 95% intervals come from resampling whole students{" "}
              {report.bootstrap.toLocaleString("en-IN")} times.
            </Step>
          </ol>
          <p className="text-muted-foreground border-t pt-4 text-xs leading-relaxed">
            Saved report from {day.format(new Date(report.generatedAt))}: schedulers{" "}
            {Object.values(report.schedulers).join(" and ")}, resampling seed “{report.seed}”
            {cohort && `, cohort “${cohort.seed}” (${cohort.version}, config ${cohort.configHash})`}
            . Reproduce it with <code>npm run db:seed</code> and then{" "}
            <code>npm run eval:snapshot</code>.
          </p>
        </section>

        <section aria-labelledby="numbers" className="study-panel">
          <details>
            <summary className="font-display cursor-pointer text-xl font-bold" id="numbers">
              All the numbers
            </summary>
            <div className="mt-4 flex flex-col gap-6">
              {groups.map((group) => (
                <NumbersTable key={group.name} group={group} />
              ))}
            </div>
          </details>
        </section>
      </PageShell>
    </>
  );
}

function Stat({
  icon: Icon,
  color,
  label,
  value,
  detail,
}: {
  icon: typeof Users;
  color: string;
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <div className="bg-muted/50 flex items-center gap-3 rounded-2xl p-4">
      <span className="study-icon size-10 shrink-0" style={hue(color)}>
        <Icon aria-hidden className="size-5" />
      </span>
      <div className="flex min-w-0 flex-col-reverse">
        <dt className="text-muted-foreground text-xs font-medium">
          {label}
          {detail && <span className="block tabular-nums">{detail}</span>}
        </dt>
        <dd className="font-display text-2xl font-bold tabular-nums">{value}</dd>
      </div>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex flex-col gap-1.5">
      <span className="hue-chip self-start" style={hue("var(--evaluation)")}>
        {n} · {title}
      </span>
      <p className="text-muted-foreground">{children}</p>
    </li>
  );
}

function Finding({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  const Icon = ok ? CircleCheck : CircleMinus;
  return (
    <li className="flex gap-2.5">
      <Icon
        aria-hidden
        className={ok ? "text-solid mt-0.5 size-4 shrink-0" : "text-fading mt-0.5 size-4 shrink-0"}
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
      <strong>{groupTitle(group)}:</strong> {versusSm2} {versusConstant}.{gap}
    </Finding>
  );
}

function NumbersTable({ group }: { group: EvaluationGroup }) {
  const rows = [FSRS_KEY, SM2_KEY, CONSTANT_KEY, ORACLE_KEY].flatMap((key) => {
    const m = model(group, key);
    return m ? [m] : [];
  });
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] text-sm">
        <caption className="mb-2 text-left font-semibold">
          {groupTitle(group)}{" "}
          <span className="text-muted-foreground font-normal">
            · {group.students} students, {group.answers.toLocaleString("en-IN")} answers,{" "}
            {pct(group.correctRate)} correct
          </span>
        </caption>
        <thead className="text-muted-foreground text-left text-xs">
          <tr className="border-b">
            <th className="py-2 pr-4 font-medium">Model</th>
            <th className="py-2 pr-4 font-medium">Log loss [95%]</th>
            <th className="py-2 pr-4 font-medium">AUC [95%]</th>
            <th className="py-2 pr-4 font-medium">Calibration error</th>
            <th className="py-2 font-medium">Brier</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.map((m) => (
            <tr key={m.key} className="border-b last:border-0">
              <th scope="row" className="py-2 pr-4 text-left font-medium">
                {m.label}
              </th>
              <td className="py-2 pr-4">
                {fixed(m.logLoss.value)} [{fixed(m.logLoss.low)}, {fixed(m.logLoss.high)}]
              </td>
              <td className="py-2 pr-4">
                {fixed(m.auc.value)} [{fixed(m.auc.low)}, {fixed(m.auc.high)}]
              </td>
              <td className="py-2 pr-4">{fixed(m.rmseBins.value)}</td>
              <td className="py-2">{fixed(m.brier)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-muted-foreground mt-2 text-xs tabular-nums">
        FSRS-6 − SM-2 log loss: {fixed(group.difference.logLoss.value, 4)} [
        {fixed(group.difference.logLoss.low, 4)}, {fixed(group.difference.logLoss.high, 4)}]
      </p>
    </div>
  );
}
