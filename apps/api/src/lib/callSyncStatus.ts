import { agentCallLogs, agentDevices } from "@propninja/db";
import { and, inArray, sql } from "drizzle-orm";
import type { Database } from "./db.js";

export function latestIsoTimestamp(values: Array<string | Date | null | undefined>): string | null {
  let latest: string | null = null;
  for (const value of values) {
    if (!value) continue;
    const parsed = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(parsed.getTime())) continue;
    const iso = parsed.toISOString();
    if (!latest || iso > latest) latest = iso;
  }
  return latest;
}

/** Latest server-confirmed customer handset sync for each user. Does not change call totals. */
export async function listLatestCustomerCallSync(
  database: Database,
  userIds: string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(userIds)].filter((id) => id.length > 0);
  const result = new Map<string, string>();
  if (unique.length === 0) return result;

  const [devices, logs] = await Promise.all([
    database
      .select({
        userId: agentDevices.userId,
        syncedAt: sql<Date | string | null>`max(${agentDevices.lastCallLogSyncAt})`,
      })
      .from(agentDevices)
      .where(inArray(agentDevices.userId, unique))
      .groupBy(agentDevices.userId),
    database
      .select({
        userId: agentCallLogs.userId,
        syncedAt: sql<Date | string | null>`max(${agentCallLogs.createdAt})`,
      })
      .from(agentCallLogs)
      .where(
        and(inArray(agentCallLogs.userId, unique), sql`${agentCallLogs.eventId} like 'cust:%'`),
      )
      .groupBy(agentCallLogs.userId),
  ]);

  for (const row of [...devices, ...logs]) {
    const iso = latestIsoTimestamp([row.syncedAt]);
    if (!iso) continue;
    const previous = result.get(row.userId);
    if (!previous || iso > previous) result.set(row.userId, iso);
  }
  return result;
}
