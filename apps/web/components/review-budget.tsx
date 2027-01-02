"use client";

import { Popover } from "@base-ui/react/popover";
import { useActionState, useId } from "react";
import { saveDailyBudget } from "@/app/review/budget-action";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { POPUP } from "@/components/ui/popup";

/** How many minutes a day the plan may take. */
export function ReviewBudget({ minutes, min, max }: { minutes: number; min: number; max: number }) {
  const [message, action, pending] = useActionState(saveDailyBudget, null);
  const id = useId();

  return (
    <Popover.Root>
      <Popover.Trigger className={buttonVariants({ variant: "outline" })}>
        Set study time
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={6} align="end" collisionPadding={16} className="z-50">
          <Popover.Popup className={`${POPUP} w-72 p-4`}>
            <form action={action} className="flex flex-col gap-3">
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
              <p className="text-muted-foreground text-[0.8125rem]">
                Changes apply when your next daily plan is built.
              </p>
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : "Save"}
              </Button>
              {message && (
                <p role="status" className="text-muted-foreground text-[0.8125rem]">
                  {message}
                </p>
              )}
            </form>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
