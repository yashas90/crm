import { addDaysToDateKey, getIstDateKey } from "@propninja/types/ist";

const OPEN_VISIT_STATUSES = ["scheduled", "reminder_sent", "checked_in", "in_progress"] as const;

export function isOpenSiteVisit(status: string): boolean {
  return (OPEN_VISIT_STATUSES as readonly string[]).includes(status);
}

export function scheduledVisitRange(now = new Date()) {
  const today = getIstDateKey(now);
  return {
    today,
    dateFrom: addDaysToDateKey(today, -30),
    dateTo: addDaysToDateKey(today, 90),
  };
}

export function visitDayTitle(date: string, today: string): string {
  if (date === today) return "Today";
  if (date === addDaysToDateKey(today, 1)) return "Tomorrow";
  if (date < today) return `Earlier · ${date}`;
  return date;
}

export type VisitDayRow<T> =
  | { kind: "day"; date: string; title: string; count: number }
  | { kind: "visit"; visit: T };

export function groupVisitsByDay<
  T extends { id: string; visitDate: string; visitTime: string; status: string },
>(visits: T[], today: string): VisitDayRow<T>[] {
  const byDate = new Map<string, T[]>();
  for (const visit of visits) {
    if (!isOpenSiteVisit(visit.status)) continue;
    const day = byDate.get(visit.visitDate) ?? [];
    day.push(visit);
    byDate.set(visit.visitDate, day);
  }

  const rows: VisitDayRow<T>[] = [];
  for (const date of [...byDate.keys()].sort()) {
    const dayVisits = (byDate.get(date) ?? [])
      .slice()
      .sort((a, b) => a.visitTime.localeCompare(b.visitTime) || a.id.localeCompare(b.id));
    rows.push({
      kind: "day",
      date,
      title: visitDayTitle(date, today),
      count: dayVisits.length,
    });
    for (const visit of dayVisits) rows.push({ kind: "visit", visit });
  }
  return rows;
}
