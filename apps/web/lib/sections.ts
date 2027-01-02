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

/** The app's sections, as the navigation shows them. */
export type Section = "today" | "notes" | "review" | "duels" | "exams" | "progress" | "evaluation";

export const SECTIONS: Record<Section, { href: string; label: string; icon: LucideIcon }> = {
  today: { href: "/", label: "Today", icon: House },
  notes: { href: "/notes", label: "Notes", icon: BookOpen },
  review: { href: "/review", label: "Review", icon: RotateCcw },
  duels: { href: "/duels", label: "Duels", icon: Swords },
  exams: { href: "/exams", label: "Exams", icon: CalendarDays },
  progress: { href: "/progress", label: "Progress", icon: ChartNoAxesColumnIncreasing },
  evaluation: { href: "/evaluation", label: "Evaluation", icon: FlaskConical },
};

/** The navigation, in its two groups. */
export const SECTION_GROUPS: { label: string; sections: Section[] }[] = [
  { label: "Study", sections: ["today", "notes", "review", "duels", "exams"] },
  { label: "Insights", sections: ["progress", "evaluation"] },
];
