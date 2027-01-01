const DAY_MS = 86_400_000;

/** When the daily job is scheduled, in UTC. Keep it the same as in `vercel.json`. */
export const DAILY_RUN_HOUR = 15;
const MOST_DAYS_BACK = 30;

/**
 * The moment a daily run ends, however late it starts, so running it again the
 * same day covers the same 24 hours. `date` picks an earlier day. Null if that
 * isn't a day the job can fill.
 */
export function dailyRunEnd(startedAt: number, date: string | null): number | null {
  const offset = DAILY_RUN_HOUR * 3_600_000;
  const latest = Math.floor((startedAt - offset) / DAY_MS) * DAY_MS + offset;
  if (date === null) return latest;
  const midnight = Date.parse(`${date}T00:00:00Z`);
  // JavaScript reads 30 February as 2 March.
  if (Number.isNaN(midnight) || new Date(midnight).toISOString().slice(0, 10) !== date) return null;
  const end = midnight + offset;
  return end <= latest && end > latest - MOST_DAYS_BACK * DAY_MS ? end : null;
}
