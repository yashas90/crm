import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { CALLING_REPORT_REFETCH_MS, callingReportLiveOptions } from "./callingReportLive";

describe("calling report live refresh", () => {
  it("polls every 30 seconds only while the report is visible", () => {
    expect(CALLING_REPORT_REFETCH_MS).toBe(30_000);
    expect(callingReportLiveOptions(true)).toMatchObject({
      refetchInterval: 30_000,
      refetchIntervalInBackground: false,
      refetchOnWindowFocus: true,
    });
    expect(callingReportLiveOptions(false).refetchInterval).toBe(false);
  });

  it("replaces a calling snapshot in one step and keeps the previous until then", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const queryKey = ["reports", "calls", "live"];
    let release: (value: { totalCalls: number }) => void = () => undefined;
    const second = new Promise<{ totalCalls: number }>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    const first = await client.fetchQuery({
      queryKey,
      queryFn: () => {
        calls += 1;
        if (calls === 1) return Promise.resolve({ totalCalls: 49 });
        return second;
      },
    });
    const pending = client.fetchQuery({
      queryKey,
      queryFn: () => second,
    });
    expect(client.getQueryData(queryKey)).toEqual(first);
    expect(first).toEqual({ totalCalls: 49 });
    release({ totalCalls: 87 });
    await expect(pending).resolves.toEqual({ totalCalls: 87 });
    expect(client.getQueryData(queryKey)).toEqual({ totalCalls: 87 });
  });

  it("keeps two employee sessions on separate report snapshots", async () => {
    const admin = new QueryClient();
    const manager = new QueryClient();
    await admin.fetchQuery({
      queryKey: ["reports", "calls", "user", "admin-view"],
      queryFn: async () => ({ totalCalls: 87 }),
    });
    await manager.fetchQuery({
      queryKey: ["reports", "calls", "user", "manager-view"],
      queryFn: async () => ({ totalCalls: 12 }),
    });
    expect(admin.getQueryData(["reports", "calls", "user", "manager-view"])).toBeUndefined();
    expect(manager.getQueryData(["reports", "calls", "user", "admin-view"])).toBeUndefined();
    expect(admin.getQueryData(["reports", "calls", "user", "admin-view"])).toEqual({
      totalCalls: 87,
    });
  });
});
