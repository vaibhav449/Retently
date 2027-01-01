import { readdirSync, readFileSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { chunkMarkdown } from "@repo/ingest";
import { defaultEmbeddingModel, embedTexts, similarityText } from "@repo/llm";
import { SEARCH } from "../src/config";
import { gistOf } from "../src/meaning";
import { memoryDb } from "./memory-db";

// How close must two topics be to count as one, and two notes to count as similar? Calls the real
// embedding model once (about 100 short texts, well under a cent), so it is run by hand when the
// model or the limits in config.ts change:
//   npm run eval:topics
// Add topics that students really typed as they come in: these are made up.

/** Subjects, their topics, and each topic as different students might type it. */
const SUBJECTS: string[][][] = [
  [
    ["CPU scheduling", "process scheduling", "cpu schedulling in OS"],
    ["deadlocks", "deadlock prevention and avoidance"],
    ["paging and virtual memory", "virtual memory"],
  ],
  [
    ["normalization", "normal forms in DBMS", "database normalisation"],
    ["SQL joins", "joins in sql"],
    ["transactions and concurrency control", "ACID transactions"],
  ],
  [
    ["binary search trees", "BST"],
    ["graph traversal", "BFS and DFS"],
    ["dynamic programming", "DP problems"],
    ["sorting algorithms", "quick sort and merge sort"],
  ],
  [
    ["TCP congestion control", "congestion control in computer networks"],
    ["OSI model", "7 layers of networking"],
    ["IP addressing and subnetting", "subnet masks"],
  ],
  [
    ["photosynthesis", "how plants make food"],
    ["cellular respiration", "aerobic respiration"],
    ["human heart", "the heart and circulation"],
    ["Mendelian genetics", "laws of inheritance"],
  ],
  [
    ["laws of thermodynamics", "thermodynamics"],
    ["electrostatics", "electric charges and fields"],
    ["ray optics", "reflection and refraction of light"],
  ],
  [
    ["chemical bonding", "ionic and covalent bonds"],
    ["periodic table", "periodic trends"],
  ],
  [
    ["Mughal empire", "Mughal dynasty in India"],
    ["French Revolution", "the revolution of 1789 in France"],
    ["Indian freedom struggle", "Indian independence movement"],
  ],
  [
    ["integration", "definite and indefinite integrals"],
    ["probability", "Bayes theorem and probability"],
  ],
];

interface Entry {
  name: string;
  subject: string;
  /** Equal for two names of one topic, or two notes on one subject. */
  group: string;
}
interface Pair {
  kind: "same" | "related" | "other";
  score: number;
  names: string;
}

/**
 * The sample notes of eval/ask, each cut in two: the halves have other words and other headings but
 * one subject, like the notes of two students on one course. Only the first half keeps the title.
 */
function readNotes(): (Entry & { text: string })[] {
  const folder = fileURLToPath(new URL("../../../eval/ask/notes", import.meta.url));
  return readdirSync(folder).flatMap((file) => {
    const title = basename(file, ".md").replaceAll("-", " ");
    const passages = chunkMarkdown(readFileSync(`${folder}/${file}`, "utf8"));
    const middle = Math.ceil(passages.length / 2);
    return [
      { name: `${title} 1`, text: gistOf(title, passages.slice(0, middle)) },
      { name: `${title} 2`, text: gistOf("My notes", passages.slice(middle)) },
    ].flatMap(({ name, text }) =>
      text === null ? [] : [{ name, subject: title, group: title, text }],
    );
  });
}

const cosine = (a: readonly number[], b: readonly number[]) => {
  const dot = (x: readonly number[], y: readonly number[]) =>
    x.reduce((sum, value, index) => sum + value * (y[index] ?? 0), 0);
  return dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b));
};

function pairsOf(entries: readonly Entry[], vectors: readonly number[][]): Pair[] {
  return entries.flatMap((a, i) =>
    entries.slice(i + 1).map((b, offset) => ({
      kind: a.group === b.group ? "same" : a.subject === b.subject ? "related" : "other",
      score: cosine(vectors[i] ?? [], vectors[i + 1 + offset] ?? []),
      names: `${a.name} ~ ${b.name}`,
    })),
  );
}

function report(title: string, pairs: readonly Pair[], limit: number): void {
  const same = pairs.filter(({ kind }) => kind === "same").sort((a, b) => a.score - b.score);
  const rest = pairs.filter(({ kind }) => kind !== "same").sort((a, b) => b.score - a.score);
  console.log(`\n${title}: ${same.length} pairs that belong together, ${rest.length} that do not`);
  for (let step = -4; step <= 4; step++) {
    const at = limit + step * 0.02;
    const found = same.filter(({ score }) => score >= at).length;
    const wrong = rest.filter(({ score }) => score >= at).length;
    const mark = step === 0 ? "  <- now" : "";
    console.log(`  ${at.toFixed(2)}: found ${found}/${same.length}, wrong ${wrong}${mark}`);
  }
  const line = ({ names, score }: Pair) => `    ${score.toFixed(3)} ${names}`;
  console.log("  furthest apart of those that belong together:");
  console.log(same.slice(0, 8).map(line).join("\n"));
  console.log("  closest of the others:");
  console.log(rest.slice(0, 8).map(line).join("\n"));
}

const topics: Entry[] = SUBJECTS.flatMap((names, subject) =>
  names.flatMap((group, topic) =>
    group.map((name) => ({ name, subject: String(subject), group: `${subject}.${topic}` })),
  ),
);
const notes = readNotes();
const { db, spent } = memoryDb();
const vectors = await embedTexts(
  {
    db,
    clock: { now: () => new Date() },
    dailyBudgetUsd: 0.05,
    embeddingModel: defaultEmbeddingModel(),
  },
  "eval",
  [...topics.map(({ name }) => name), ...notes.map(({ text }) => text)].map(similarityText),
);
report("Topics", pairsOf(topics, vectors.slice(0, topics.length)), SEARCH.sameTopic);
report("Notes", pairsOf(notes, vectors.slice(topics.length)), SEARCH.similarNotes);
console.log(`\n${vectors.length} texts, $${spent().toFixed(4)}`);
