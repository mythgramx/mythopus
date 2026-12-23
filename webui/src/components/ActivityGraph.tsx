import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api.ts";
import { ACTIVITY_LEVEL_HINTS, activityLevel } from "../lib/activity.ts";
import type { ActivityDay, ActivityResponse } from "../lib/types.ts";

const MONTH_FORMAT = new Intl.DateTimeFormat(undefined, { month: "short" });
const DAY_FORMAT = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
});
const WEEKDAYS = ["", "Mon", "", "Wed", "", "Fri", ""] as const;

function dateFromKey(value: string): Date {
  return new Date(`${value}T12:00:00`);
}

function buildWeeks(days: ActivityDay[]): (ActivityDay | null)[][] {
  const weeks: (ActivityDay | null)[][] = [];
  for (let index = 0; index < days.length; index += 7) {
    const week: (ActivityDay | null)[] = days.slice(index, index + 7);
    while (week.length < 7) week.push(null);
    weeks.push(week);
  }
  return weeks;
}

function monthLabels(weeks: (ActivityDay | null)[][]): string[] {
  let previousMonth = -1;
  return weeks.map((week, index) => {
    const first = week.find((day): day is ActivityDay => day !== null);
    if (!first) return "";
    const date = dateFromKey(first.date);
    const month = date.getMonth();
    if (index > 0 && month === previousMonth) return "";
    previousMonth = month;
    return MONTH_FORMAT.format(date);
  });
}

function taskCount(count: number): string {
  if (count === 0) return "No tasks";
  return `${count} ${count === 1 ? "task" : "tasks"}`;
}

function cellLabel(day: ActivityDay, today: string): string {
  if (day.date === today) return `${taskCount(day.count)} today`;
  return `${taskCount(day.count)} on ${DAY_FORMAT.format(dateFromKey(day.date))}`;
}

export function ActivityGraph() {
  const [activity, setActivity] = useState<ActivityResponse | null>(null);
  const [focused, setFocused] = useState<ActivityDay | null>(null);

  useEffect(() => {
    let live = true;
    api
      .activity()
      .then((res) => {
        if (!live) return;
        setActivity(res);
        let initial = res.days[res.days.length - 1] ?? null;
        for (let index = res.days.length - 1; index >= 0; index -= 1) {
          if (res.days[index].count > 0) {
            initial = res.days[index];
            break;
          }
        }
        setFocused(initial);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const weeks = useMemo(() => (activity ? buildWeeks(activity.days) : []), [activity]);
  const months = useMemo(() => monthLabels(weeks), [weeks]);

  if (!activity || weeks.length === 0) return null;

  const activeDays = activity.activeDays === 1 ? "1 active day" : `${activity.activeDays} active days`;
  const focusDate = focused
    ? focused.date === activity.end
      ? "Today"
      : DAY_FORMAT.format(dateFromKey(focused.date))
    : "";
  const focusCount = focused ? taskCount(focused.count) : "";

  return (
    <section className="profile-activity" aria-labelledby="profile-activity-title">
      <header className="profile-activity-head">
        <div>
          <h2 id="profile-activity-title">Activity</h2>
          <p>Tasks you started in this profile over the last year. The green gets brighter as you start more.</p>
        </div>
        <div className="profile-activity-readout" aria-live="polite">
          <span>{focusDate}</span>
          <strong className={focused && focused.count > 0 ? "has-tasks" : undefined}>{focusCount}</strong>
        </div>
      </header>

      <div className="profile-activity-scroll">
        <div className="profile-activity-grid-wrap">
          <div className="profile-activity-weekdays" aria-hidden="true">
            {WEEKDAYS.map((label, index) => (
              <span key={index}>{label}</span>
            ))}
          </div>
          <div className="profile-activity-grid-column">
            <div className="profile-activity-months" aria-hidden="true">
              {months.map((label, index) => (
                <span className="profile-activity-month" key={index}>
                  {label}
                </span>
              ))}
            </div>
            <div
              className="profile-activity-grid"
              role="grid"
              aria-label={`Task activity from ${activity.start} to ${activity.end}`}
            >
              {weeks.map((week, weekIndex) => (
                <div className="profile-activity-week" role="row" key={weekIndex}>
                  {week.map((day, dayIndex) =>
                    day ? (
                      <span
                        className={`activity-cell level-${activityLevel(day.count)}`}
                        role="gridcell"
                        key={day.date}
                        tabIndex={day.count > 0 ? 0 : -1}
                        aria-label={cellLabel(day, activity.end)}
                        aria-current={day.date === activity.end ? "date" : undefined}
                        onPointerEnter={() => setFocused(day)}
                        onFocus={() => setFocused(day)}
                        onClick={() => setFocused(day)}
                      />
                    ) : (
                      <span className="activity-cell future" aria-hidden="true" key={`future-${dayIndex}`} />
                    ),
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <footer className="profile-activity-foot">
        <span>
          {activity.total} {activity.total === 1 ? "task" : "tasks"}, {activeDays}
        </span>
        <div
          className="profile-activity-scale"
          role="img"
          aria-label="Green intensity: quieter days are dark, busier days are light"
        >
          <span>Quieter</span>
          <span className="activity-swatch level-0" title={ACTIVITY_LEVEL_HINTS[0]} />
          {([1, 2, 3, 4] as const).map((level) => (
            <span
              className={`activity-swatch level-${level}`}
              key={level}
              title={ACTIVITY_LEVEL_HINTS[level]}
            />
          ))}
          <span>Busier</span>
        </div>
      </footer>
    </section>
  );
}
