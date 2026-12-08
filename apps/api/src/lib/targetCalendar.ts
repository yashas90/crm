import { getIstDateKey } from "@propninja/types/ist";

export const DAILY_PRESETS = {
  callAttempts: 200,
  talkMinutes: 180,
  followUps: 20,
  siteVisits: 2,
} as const;

export const MONTHLY_PRESETS = {
  siteVisits: 20,
  bookings: 4,
  revenue: "500000.00",
} as const;

export function istToday(now = new Date()): string {
  return getIstDateKey(now);
}

export function weekdayUtc(isoDate: string): number {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1)).getUTCDay();
}

/** Matches agent_target_next_working_day. Sunday and Monday move to Tuesday. */
export function nextWorkingDay(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
  const add = date.getUTCDay() === 0 ? 2 : 1;
  date.setUTCDate(date.getUTCDate() + add);
  return date.toISOString().slice(0, 10);
}

export function nextMonthStart(isoDate: string): string {
  const [year, month] = isoDate.split("-").map(Number);
  const nextMonth = month === 12 ? 1 : (month ?? 1) + 1;
  const nextYear = month === 12 ? (year ?? 1970) + 1 : (year ?? 1970);
  return `${nextYear}-${String(nextMonth).padStart(2, "0")}-01`;
}

export function isTargetWorkingDay(isoDate: string): boolean {
  return weekdayUtc(isoDate) !== 1;
}

export function parseTargetInteger(value: unknown): number | null {
  if (value == null || value === "") return null;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 1_000_000) {
    throw new Error("target integer is invalid");
  }
  return value;
}

/** Accepts a finite non-negative value with at most two decimal places and 16 digits. */
export function parseTargetMoney(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) throw new Error("target amount is invalid");
    const text = value.toFixed(2);
    if (Number(text) !== value) throw new Error("target amount precision is invalid");
    return validateMoneyText(text);
  }
  if (typeof value !== "string") throw new Error("target amount is invalid");
  return validateMoneyText(value.trim());
}

function validateMoneyText(value: string): string {
  if (!/^\d{1,14}(\.\d{1,2})?$/.test(value)) throw new Error("target amount precision is invalid");
  const [whole, fraction = ""] = value.split(".");
  if ((whole?.length ?? 0) + fraction.length > 16)
    throw new Error("target amount precision is invalid");
  return `${whole}.${fraction.padEnd(2, "0")}`;
}
