import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createDb } from "@repo/db";
import { type CompareReport, compareSchedulers, type GroupReport } from "./compare";
import { loadSyntheticLogs, readTruth, SCHEDULERS } from "./index";

const HELP = `npm run eval:compare -- [options]

Replays the synthetic students' review log through FSRS-6 and SM-2 and scores how well each
predicted every answer (09-evaluation.md E1). Reads the database in DATABASE_URL; writes nothing
there.

  --truth <path>      the truth sidecar (default eval/out/truth-retently-synth.jsonl); adds the
                      oracle and the split by hidden forgetting family
  --bootstrap <n>     bootstrap resamples of students for the 95% intervals (default 1000)
  --out <path>        where to write the JSON report (default eval/out/compare.json)
  --help`;

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

const { values } = parseArgs({
  options: {
    truth: { type: "string", default: here("../out/truth-retently-synth.jsonl") },
    bootstrap: { type: "string", default: "1000" },
    out: { type: "string", default: here("../out/compare.json") },
    help: { type: "boolean", default: false },
  },
});

if (values.help) {
  console.log(HELP);
  process.exit(0);
}

if (!process.env.DATABASE_URL) {
  try {
    loadEnvFile(here("../../.env"));
  } catch {
    // No .env: DATABASE_URL must come from the environment.
  }
}
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set (run `npm run infra:up` and check .env)");
  process.exit(2);
}

const fixed = (n: number, digits = 3) => (Number.isFinite(n) ? n.toFixed(digits) : "—");

function printGroup(group: GroupReport) {
  console.log(
    `\n${group.name}: ${group.students} students, ${group.answers} answers scored (correct ${(group.correctRate * 100).toFixed(1)}%)`,
  );
  console.log(
    "  model                       log loss [95% CI]         AUC [95% CI]       RMSE(bins)",
  );
  for (const m of group.models) {
    console.log(
      `  ${m.label.padEnd(27)} ${fixed(m.logLoss.value)} [${fixed(m.logLoss.low)}, ${fixed(m.logLoss.high)}]   ${fixed(m.auc.value)} [${fixed(m.auc.low)}, ${fixed(m.auc.high)}]   ${fixed(m.rmseBins.value)}`,
    );
  }
  const d = group.difference;
  console.log(
    `  ${d.a} − ${d.b} log loss: ${fixed(d.logLoss.value, 4)} [${fixed(d.logLoss.low, 4)}, ${fixed(d.logLoss.high, 4)}]`,
  );
}

const { db, close } = createDb(url);
try {
  const truth = readTruth(values.truth);
  const students = await loadSyntheticLogs(db, truth);
  if (students.length === 0) {
    console.error("No synthetic students in this database: run `npm run db:seed` first.");
    process.exit(1);
  }
  const report: CompareReport = compareSchedulers(SCHEDULERS, students, {
    bootstrap: Number(values.bootstrap),
    cohort: truth?.cohort ?? null,
  });
  console.log(
    truth
      ? `Truth sidecar: ${values.truth}`
      : "No truth sidecar found: no oracle, no split by family.",
  );
  printGroup(report.overall);
  report.byFamily.forEach(printGroup);
  mkdirSync(dirname(values.out), { recursive: true });
  writeFileSync(values.out, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`\nReport: ${values.out}`);
} finally {
  await close();
}
