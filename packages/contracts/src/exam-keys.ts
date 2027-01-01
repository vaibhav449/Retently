import { z } from "zod";

/** The exams a student can pick from a list. Anything else is "other" with a typed name. */
export const EXAM_KEYS = [
  "jee-main",
  "jee-advanced",
  "neet-ug",
  "gate-cs",
  "gate-ec",
  "gate-ee",
  "gate-me",
  "gate-other",
  "upsc-cse",
  "cat",
  "gre",
  "gmat",
  "ca",
  "other",
] as const;

export const examKeySchema = z.enum(EXAM_KEYS);
export type ExamKey = z.infer<typeof examKeySchema>;

export const EXAM_LABELS: Readonly<Record<ExamKey, string>> = {
  "jee-main": "JEE Main",
  "jee-advanced": "JEE Advanced",
  "neet-ug": "NEET UG",
  "gate-cs": "GATE Computer Science",
  "gate-ec": "GATE Electronics",
  "gate-ee": "GATE Electrical",
  "gate-me": "GATE Mechanical",
  "gate-other": "GATE (another paper)",
  "upsc-cse": "UPSC Civil Services",
  cat: "CAT",
  gre: "GRE",
  gmat: "GMAT",
  ca: "CA",
  other: "Another exam",
};
