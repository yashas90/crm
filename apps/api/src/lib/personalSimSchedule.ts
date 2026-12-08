export type PersonalSimWorkingSchedule = {
  timezone: "Asia/Kolkata";
  workingDays: number[];
  opensAt: string;
  closesAt: string;
  deadlineWorkingMinutes: number;
};

export const DEFAULT_PERSONAL_SIM_SCHEDULE: PersonalSimWorkingSchedule = {
  timezone: "Asia/Kolkata",
  workingDays: [0, 2, 3, 4, 5, 6],
  opensAt: "10:00",
  closesAt: "19:00",
  deadlineWorkingMinutes: 30,
};

const KOLKATA_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

function wallClock(instant: Date): Date {
  return new Date(instant.getTime() + KOLKATA_OFFSET_MS);
}

function fromWallClock(wall: Date): Date {
  return new Date(wall.getTime() - KOLKATA_OFFSET_MS);
}

function minutesOf(value: string): number {
  const [hour, minute] = value.split(":");
  return Number(hour) * 60 + Number(minute);
}

function atMinutes(wall: Date, minutes: number): Date {
  const next = new Date(wall.getTime());
  next.setUTCHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return next;
}

function nextWorkingOpen(wall: Date, workingDays: Set<number>, opens: number): Date {
  const cursor = new Date(wall.getTime());
  cursor.setUTCDate(cursor.getUTCDate() + 1);
  cursor.setUTCHours(0, 0, 0, 0);
  for (let day = 0; day < 8; day += 1) {
    if (workingDays.has(cursor.getUTCDay())) return atMinutes(cursor, opens);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  throw new Error("working schedule has no open day");
}

/** Frozen deadline. Minutes outside the working window do not count. */
export function addWorkingMinutes(
  start: Date | string,
  schedule: PersonalSimWorkingSchedule,
): Date {
  const instant = start instanceof Date ? start : new Date(start);
  const opens = minutesOf(schedule.opensAt);
  const closes = minutesOf(schedule.closesAt);
  const workingDays = new Set(schedule.workingDays);
  let cursor = wallClock(instant);
  let remaining = schedule.deadlineWorkingMinutes;

  for (let step = 0; step < 21 && remaining > 0; step += 1) {
    const day = cursor.getUTCDay();
    const minute = cursor.getUTCHours() * 60 + cursor.getUTCMinutes();
    const partial = cursor.getUTCSeconds() > 0 || cursor.getUTCMilliseconds() > 0;
    if (!workingDays.has(day) || minute > closes || (minute === closes && partial)) {
      cursor = nextWorkingOpen(cursor, workingDays, opens);
      continue;
    }
    if (minute < opens || (minute === opens && partial && minute < opens)) {
      cursor = atMinutes(cursor, opens);
      continue;
    }
    const available = closes - minute;
    const consumed = Math.min(remaining, available);
    cursor = new Date(cursor.getTime() + consumed * 60 * 1000);
    remaining -= consumed;
    if (remaining > 0) cursor = nextWorkingOpen(cursor, workingDays, opens);
  }

  if (remaining > 0) throw new Error("working deadline did not resolve");
  return fromWallClock(cursor);
}
