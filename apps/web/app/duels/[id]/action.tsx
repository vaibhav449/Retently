"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { failureText } from "@/lib/duel-client";
import { Problem } from "../parts";

/** Runs one action on the duel, and shows the duel it answers with. */
export type Act = (path: string, body?: unknown) => Promise<void>;

/** A button that runs one action, and shows why when it was refused. */
export function ActionButton({
  label,
  onClick,
  variant = "ghost",
}: {
  label: string;
  onClick: () => Promise<void>;
  variant?: "default" | "outline" | "ghost" | "destructive";
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setProblem(null);
    try {
      await onClick();
    } catch (error) {
      setProblem(failureText(error));
    }
    setBusy(false);
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        variant={variant}
        // Its text, not its invisible box, lines up with what is above.
        className={variant === "ghost" ? "-ms-3.5" : undefined}
        disabled={busy}
        onClick={() => void run()}
      >
        {label}
      </Button>
      {problem && <Problem>{problem}</Problem>}
    </div>
  );
}
