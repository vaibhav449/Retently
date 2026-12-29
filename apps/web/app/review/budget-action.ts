"use server";

import { DEFAULT_QUEUE } from "@repo/revision";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";

export async function saveDailyBudget(_previous: string | null, form: FormData) {
  const user = await requireUser();
  const minutes = Number(form.get("minutes"));
  const [min, max] = DEFAULT_QUEUE.budgetBoundsSec;
  const dailyBudgetSec = minutes * 60;
  if (!Number.isInteger(minutes) || dailyBudgetSec < min || dailyBudgetSec > max) {
    return `Enter a whole number from ${min / 60} to ${max / 60}.`;
  }

  try {
    await getDb().revisionSettings.upsert({
      where: { userId: user.id },
      create: { userId: user.id, dailyBudgetSec },
      update: { dailyBudgetSec },
    });
  } catch (error) {
    console.error(error);
    return "Couldn’t save your time budget. Try again.";
  }
  revalidatePath("/");
  return "Saved for your next daily plan.";
}
