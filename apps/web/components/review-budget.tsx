"use client";

import { Clock3 } from "lucide-react";
import { useActionState, useId } from "react";
import { saveDailyBudget } from "@/app/review/budget-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ReviewBudget({ minutes, min, max }: { minutes: number; min: number; max: number }) {
  const [message, action, pending] = useActionState(saveDailyBudget, null);
  const id = useId();

  return (
    <details className="relative">
      <summary className="text-muted-foreground hover:text-foreground flex min-h-9 cursor-pointer list-none items-center gap-2 rounded-lg border px-2.5 text-xs font-medium transition-colors [&::-webkit-details-marker]:hidden">
        <Clock3 aria-hidden className="size-3.5" />
        Set study time
      </summary>
      <form
        action={action}
        className="bg-card fixed inset-x-4 z-45 sm:absolute sm:inset-x-auto sm:right-0 mt-2 grid gap-3 sm:w-64 rounded-xl border p-4 shadow-lg"
      >
        <Label htmlFor={id}>Daily study time in minutes</Label>
        <Input
          key={minutes}
          id={id}
          name="minutes"
          type="number"
          defaultValue={minutes}
          min={min}
          max={max}
          step={1}
          required
        />
        <p className="text-muted-foreground text-xs">
          Changes apply when your next daily plan is built.
        </p>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        {message && (
          <p role="status" className="text-muted-foreground text-xs">
            {message}
          </p>
        )}
      </form>
    </details>
  );
}
