import type { Database } from "@repo/db";
import { addLocalDays, localDateOf, startOfLocalDate } from "@repo/revision";

export interface ActivityDay {
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  /** Solo answers that day. */
  count: number;
}

export interface Activity {
  today: string;
  /** Every local day of the last `days` days, oldest first, today last. */
  days: ActivityDay[];
  /** Consecutive days with at least one answer, ending today (or yesterday, if today is empty). */
  streak: number;
  /** Answers today. */
  todayCount: number;
  /** Questions in today's plan, or null before the plan is built. */
  planned: number | null;
}

/** Answers per local day for the heatmap and streak, and today's plan size for the hero ring. */
export async function loadActivity(
  db: Database,
  userId: string,
  timeZone: string,
  now: Date,
  days = 364,
): Promise<Activity> {
  const today = localDateOf(now, timeZone);
  const first = addLocalDays(today, -(days - 1));
  const since = startOfLocalDate(first, timeZone);
  const [rows, session] = await Promise.all([
    // reviewed_at is UTC in a column without a zone, so UTC has to be named before converting.
    // Otherwise Postgres reads it as the student's local time and the answer lands on a wrong day.
    db.$queryRaw<{ day: string; n: number }[]>`
      SELECT to_char(reviewed_at AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS day,
             count(*)::int AS n
      FROM review_log
      WHERE user_id = ${userId} AND context = 'solo' AND reviewed_at >= ${since}
      GROUP BY 1`,
    db.reviewSession.findUnique({
      where: { userId_localDate: { userId, localDate: new Date(`${today}T00:00:00Z`) } },
      select: { plan: true },
    }),
  ]);
  const byDay = new Map(rows.map((row) => [row.day, row.n]));
  const series: ActivityDay[] = Array.from({ length: days }, (_, index) => {
    const date = addLocalDays(first, index);
    return { date, count: byDay.get(date) ?? 0 };
  });

  let streak = 0;
  let index = series.length - 1;
  if (series[index]?.count === 0) index -= 1;
  for (; index >= 0 && (series[index]?.count ?? 0) > 0; index -= 1) streak += 1;

  return {
    today,
    days: series,
    streak,
    todayCount: byDay.get(today) ?? 0,
    planned: Array.isArray(session?.plan) ? session.plan.length : null,
  };
}
