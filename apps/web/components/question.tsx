import type { McqOption } from "@repo/contracts";
import { Check, X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

// The parts of a question's screen that reviews and duels share.

/** How an option looks: picked, or after the reveal the right one or the wrong pick. */
export type Mark = "chosen" | "right" | "wrong" | null;

interface OptionButtonProps {
  /** The section's colour, for hovering and for the chosen option. */
  hue: string;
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
  hue,
  letter,
  option,
  misconception,
  mark,
  disabled,
  onChoose,
}: OptionButtonProps) {
  return (
    <Button
      variant="outline"
      disabled={disabled}
      onClick={onChoose}
      style={{ "--hue": hue } as React.CSSProperties}
      className={cn(
        "hover:border-(color:--hue)/50 hover:bg-(--hue)/5 h-auto min-h-13 w-full justify-start gap-3 rounded-xl px-3 py-2.5 text-left text-[15px] whitespace-normal",
        mark !== null && "disabled:opacity-100",
        mark === "chosen" && "border-(color:--hue) bg-(--hue)/8",
        mark === "right" && "border-solid/60 bg-solid/10",
        mark === "wrong" &&
          (misconception
            ? "border-misconception/60 bg-misconception/10"
            : "border-fading/60 bg-fading/10"),
      )}
    >
      <span
        aria-hidden
        className={cn(
          "bg-muted text-muted-foreground flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold",
          mark === "right" && "bg-solid text-white dark:text-[#0b0d17]",
          mark === "wrong" &&
            (misconception
              ? "bg-misconception text-white dark:text-[#0b0d17]"
              : "bg-fading/15 text-fading"),
          mark === "chosen" && "bg-(--hue) text-white dark:text-[#0b0d17]",
        )}
      >
        {letter}
      </span>
      <span className="flex-1">{option.text}</span>
      {mark === "right" && (
        <>
          <Check aria-hidden className="text-solid" />
          <span className="sr-only">(correct answer)</span>
        </>
      )}
      {mark === "wrong" && (
        <>
          <X aria-hidden className={misconception ? "text-misconception" : "text-fading"} />
          <span className="sr-only">(your answer)</span>
        </>
      )}
    </Button>
  );
}

/**
 * Progress as one segment per question: done ones filled, the current one pulsing (adapted
 * from React Bits Starter `story-player`'s segmented progress). Long plans fall back to one bar.
 */
export function SegmentedProgress({
  done,
  planned,
  label,
  hue,
}: {
  done: number;
  planned: number;
  label: string;
  /** The section's colour. */
  hue: string;
}) {
  const props = {
    role: "progressbar",
    "aria-label": label,
    "aria-valuemin": 0,
    "aria-valuemax": planned,
    "aria-valuenow": done,
    style: { "--hue": hue } as React.CSSProperties,
  } as const;
  if (planned <= 0 || planned > 40) {
    return (
      <div {...props} className="bg-muted mb-2 h-2 w-full overflow-hidden rounded-full">
        <div
          className="bg-(--hue) h-full rounded-full transition-all"
          style={{ width: `${planned > 0 ? Math.min(100, (100 * done) / planned) : 0}%` }}
        />
      </div>
    );
  }
  return (
    <div {...props} className="mb-2 flex w-full gap-1">
      {Array.from({ length: planned }, (_, index) => (
        <span
          key={index}
          className={cn(
            "h-2 flex-1 rounded-full transition-colors duration-500",
            index < done
              ? "bg-(--hue)"
              : index === done
                ? "bg-(--hue)/45 animate-pulse"
                : "bg-muted",
          )}
        />
      ))}
    </div>
  );
}

/** A centred card for a state with nothing to do, or one thing. */
export function Notice({
  hue = "var(--primary)",
  icon,
  title,
  children,
  action,
}: {
  hue?: string;
  icon: ReactNode;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Card className="rounded-[1.5rem] py-6">
      <CardHeader className="justify-items-center gap-2 py-6 text-center">
        <span
          className="study-icon mb-2 size-14 rounded-2xl"
          style={{ "--hue": hue } as React.CSSProperties}
        >
          {icon}
        </span>
        <CardTitle className="font-display text-3xl font-bold tracking-tight">{title}</CardTitle>
        <CardDescription>{children}</CardDescription>
      </CardHeader>
      {action && (
        <CardFooter className="flex-wrap justify-center gap-2 border-0 bg-transparent">
          {action}
        </CardFooter>
      )}
    </Card>
  );
}
