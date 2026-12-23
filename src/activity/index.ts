import { repo } from "../db/repo.ts";

/** GitHub-style activity shows 53 columns, including the current week. */
export const ACTIVITY_WEEKS = 53;

export interface ActivityDay {
  /** Local calendar date in YYYY-MM-DD form. */
  date: string;
  count: number;
}

export interface ActivityResponse {
  start: string;
  end: string;
  days: ActivityDay[];
  total: number;
  max: number;
  activeDays: number;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

/** Move by calendar days at noon so DST transitions cannot skip or repeat a date. */
function addDays(date: Date, days: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12, 0, 0, 0);
  return startOfDay(next);
}

export function dayKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function startOfWeek(date: Date): Date {
  const day = startOfDay(date);
  return addDays(day, -day.getDay());
}

/** The Sunday-to-today window covered by the graph. */
export function activityRange(now = new Date(), weeks = ACTIVITY_WEEKS): { start: Date; end: Date } {
  const end = startOfDay(now);
  const start = addDays(startOfWeek(end), -(weeks - 1) * 7);
  return { start, end };
}

export function buildActivity(
  rows: readonly { day: string; count: number }[],
  now = new Date(),
  weeks = ACTIVITY_WEEKS,
): ActivityResponse {
  const { start, end } = activityRange(now, weeks);
  const counts = new Map(rows.map((row) => [row.day, row.count]));
  const days: ActivityDay[] = [];
  let total = 0;
  let max = 0;
  let activeDays = 0;

  for (let cursor = start; cursor <= end; cursor = addDays(cursor, 1)) {
    const date = dayKey(cursor);
    const count = Math.max(0, counts.get(date) ?? 0);
    days.push({ date, count });
    total += count;
    max = Math.max(max, count);
    if (count > 0) activeDays += 1;
  }

  return {
    start: dayKey(start),
    end: dayKey(end),
    days,
    total,
    max,
    activeDays,
  };
}

export async function loadActivity(now = new Date(), weeks = ACTIVITY_WEEKS): Promise<ActivityResponse> {
  const { start } = activityRange(now, weeks);
  const rows = await repo.sessionActivitySince(start.getTime());
  return buildActivity(rows, now, weeks);
}
