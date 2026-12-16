import { queryClient } from "@/lib/queryClient";
import { useEffect, useState } from "react";

export function isCancelledQueryError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const name = "name" in error ? String((error as { name?: unknown }).name) : "";
  return name === "CancelledError" || name === "AbortError";
}

/** A cancelled read, or a query that already opts out of error UI, must not warn. */
export function queryFailureShouldWarn(query: {
  observers: number;
  meta?: Record<string, unknown> | undefined;
  status: string;
  data: unknown;
  error: unknown;
}): boolean {
  if (query.observers <= 0) return false;
  if (query.meta?.suppressErrorToast) return false;
  if (isCancelledQueryError(query.error)) return false;
  return query.status === "error" && query.data !== undefined;
}

function hasStaleActiveQuery(): boolean {
  return queryClient
    .getQueryCache()
    .getAll()
    .some((query) =>
      queryFailureShouldWarn({
        observers: query.getObserversCount(),
        meta: query.meta,
        status: query.state.status,
        data: query.state.data,
        error: query.state.error,
      }),
    );
}

/** True when any mounted query failed a refresh but still has cached data. */
export function useStaleQueryBanner() {
  const [visible, setVisible] = useState(hasStaleActiveQuery);

  useEffect(() => {
    return queryClient.getQueryCache().subscribe(() => {
      setVisible(hasStaleActiveQuery());
    });
  }, []);

  return visible;
}
