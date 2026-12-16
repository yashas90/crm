import { runRefreshCycle } from "@/lib/refreshCoordinator";
import { useCallback, useRef, useState } from "react";

/**
 * RefreshControl may turn on only for this employee gesture.
 * Background refetch, focus, and polling must not pass isFetching here.
 */
export function usePullToRefresh(cycleKey: string, refetch: () => Promise<unknown>) {
  const refetchRef = useRef(refetch);
  refetchRef.current = refetch;
  const active = useRef(false);
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(() => {
    if (active.current) return Promise.resolve();
    active.current = true;
    setRefreshing(true);
    return runRefreshCycle(cycleKey, () => refetchRef.current()).finally(() => {
      active.current = false;
      setRefreshing(false);
    });
  }, [cycleKey]);

  return { refreshing, onRefresh };
}
