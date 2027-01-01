import {
  BookOpen,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  FlaskConical,
  House,
  type LucideIcon,
  RotateCcw,
  Swords,
} from "lucide-react";

/** The app's sections. Each has its own hue (packages/docs/ui-design.md §2). */
export type Section = "today" | "notes" | "review" | "duels" | "exams" | "progress" | "evaluation";

export const SECTIONS: Record<
  Section,
  { href: string; label: string; icon: LucideIcon; hue: string }
> = {
  today: { href: "/", label: "Today", icon: House, hue: "var(--today)" },
  notes: { href: "/notes", label: "Notes", icon: BookOpen, hue: "var(--notes)" },
  review: { href: "/review", label: "Review", icon: RotateCcw, hue: "var(--review)" },
  duels: { href: "/duels", label: "Duels", icon: Swords, hue: "var(--duels)" },
  exams: { href: "/exams", label: "Exams", icon: CalendarDays, hue: "var(--exams)" },
  progress: {
    href: "/progress",
    label: "Progress",
    icon: ChartNoAxesColumnIncreasing,
    hue: "var(--progress)",
  },
  evaluation: {
    href: "/evaluation",
    label: "Evaluation",
    icon: FlaskConical,
    hue: "var(--evaluation)",
  },
};

export const SECTION_ORDER: Section[] = [
  "today",
  "notes",
  "review",
  "duels",
  "exams",
  "progress",
  "evaluation",
];

/** A CSS custom property object that sets `--hue`, for `.study-icon` and `.hue-chip`. */
export function hue(color: string) {
  return { "--hue": color } as React.CSSProperties;
}
