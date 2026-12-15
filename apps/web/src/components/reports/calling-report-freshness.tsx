"use client";

import { formatDateTimeIst } from "@propninja/types/ist";
import { Button } from "@propninja/ui/button";
import { RefreshCw } from "lucide-react";

export function CallingReportFreshness({
  updatedAt,
  fetching,
  onRefresh,
}: {
  updatedAt: number;
  fetching: boolean;
  onRefresh: () => void;
}) {
  const loaded = updatedAt > 0;
  const label = loaded
    ? formatDateTimeIst(new Date(updatedAt).toISOString(), {
        dateStyle: "medium",
        timeStyle: "medium",
      })
    : "Not loaded yet";

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm">
      <p className="text-muted-foreground">
        Report updated:{" "}
        <time dateTime={loaded ? new Date(updatedAt).toISOString() : undefined}>
          {loaded ? label : "Not loaded yet"}
        </time>
        {fetching ? " · Refreshing…" : ""}
      </p>
      <Button type="button" variant="outline" size="sm" onClick={onRefresh} disabled={fetching}>
        <RefreshCw className="mr-2 h-4 w-4" />
        Manual refresh
      </Button>
    </div>
  );
}
