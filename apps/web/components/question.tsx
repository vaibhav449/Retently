import type { Confidence, McqOption } from "@repo/contracts";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";

// The parts of a question's screen that reviews and duels share.

/** How an option looks: picked, or after the reveal the right one or the wrong pick. */
export type Mark = "chosen" | "right" | "wrong" | null;

interface OptionButtonProps {
  letter: string;
  option: McqOption;
  /** The answer was a confident wrong one: the wrong option shows in the misconception colour. */
  misconception: boolean;
  mark: Mark;
  disabled: boolean;
  onChoose: () => void;
}

/** One answer of a multiple-choice question, before and after the reveal. */
export function OptionButton({
  letter,
  option,
  misconception,
  mark,
  disabled,
  onChoose,
}: OptionButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onChoose}
      className={cn(
        "border-input bg-card flex min-h-12 w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-start text-[0.9375rem] leading-snug transition-colors",
        mark === null &&
          "not-disabled:hover:border-foreground/40 not-disabled:hover:bg-accent disabled:opacity-60",
        mark === "chosen" && "border-foreground bg-accent",
        mark === "right" && "border-solid/60 bg-solid/8",
        mark === "wrong" &&
          (misconception
            ? "border-misconception/60 bg-misconception/8"
            : "border-fading/70 bg-fading/10"),
      )}
    >
      <span
        aria-hidden
        className="text-muted-foreground w-5 shrink-0 text-center text-[0.8125rem] font-medium"
      >
        {letter}
      </span>
      <span className="min-w-0 flex-1 break-words">{option.text}</span>
      {mark === "right" && (
        <>
          <Check aria-hidden className="text-solid size-4.5 shrink-0" />
          <span className="sr-only">(correct answer)</span>
        </>
      )}
      {mark === "wrong" && (
        <>
          <X
            aria-hidden
            className={cn(
              "size-4.5 shrink-0",
              misconception ? "text-misconception" : "text-fading",
            )}
          />
          <span className="sr-only">(your answer)</span>
        </>
      )}
    </button>
  );
}

/** One tick per question, filled once it is done. A long plan is one bar instead. */
export function SegmentedProgress({
  done,
  planned,
  label,
}: {
  done: number;
  planned: number;
  label: string;
}) {
  const props = {
    role: "progressbar",
    "aria-label": label,
    "aria-valuemin": 0,
    "aria-valuemax": planned,
    "aria-valuenow": done,
  } as const;
  if (planned <= 0 || planned > 40) {
    return (
      <div {...props} className="bg-foreground/10 h-1.5 w-full overflow-hidden rounded-full">
        <div
          className="bg-solid h-full rounded-full transition-[width] duration-300"
          style={{ width: `${planned > 0 ? Math.min(100, (100 * done) / planned) : 0}%` }}
        />
      </div>
    );
  }
  return (
    <div {...props} className="flex w-full gap-[3px]">
      {Array.from({ length: planned }, (_, index) => (
        <span
          key={index}
          className={cn(
            "h-1.5 flex-1 rounded-full transition-colors duration-300",
            index < done
              ? "bg-solid"
              : index === done && planned > 1
                ? "bg-foreground/30"
                : "bg-foreground/10",
          )}
        />
      ))}
    </div>
  );
}

const LEVEL: Record<Confidence, number> = { sure: 3, think_so: 2, no_idea: 1 };

/** How sure an answer was, as one to three bars. Always next to the words. */
export function ConfidenceMark({
  confidence,
  className,
}: {
  confidence: Confidence;
  className?: string;
}) {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className={cn("size-4 shrink-0", className)}>
      {[0, 1, 2].map((bar) => (
        <rect
          key={bar}
          x={1.5 + bar * 5}
          y={10 - bar * 4}
          width="3"
          height={5 + bar * 4}
          rx="1"
          fill="currentColor"
          opacity={bar < LEVEL[confidence] ? 1 : 0.22}
        />
      ))}
    </svg>
  );
}
