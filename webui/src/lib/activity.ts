export type ActivityLevel = 0 | 1 | 2 | 3 | 4;

/**
 * The graph is intentionally inverted from GitHub's: a busy day is the lightest square,
 * a quiet day stays dark. Ten or more tasks is the brightest step.
 */
export function activityLevel(count: number): ActivityLevel {
  if (count >= 10) return 4;
  if (count >= 5) return 3;
  if (count >= 3) return 2;
  if (count >= 1) return 1;
  return 0;
}

export const ACTIVITY_LEVEL_HINTS: Record<ActivityLevel, string> = {
  0: "No tasks",
  1: "1–2 tasks",
  2: "3–4 tasks",
  3: "5–9 tasks",
  4: "10+ tasks",
};
