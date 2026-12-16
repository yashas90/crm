import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useRef } from "react";

type RefreshOnFocusOptions = {
  /** Minimum ms between refetches. The effect must not rerun just because the callback identity changed. */
  minIntervalMs?: number;
};

/** Refetch when the screen gains focus. Default: at most once per 15s. */
export function useRefreshOnFocus(
  refetch: () => Promise<unknown> | undefined,
  options?: RefreshOnFocusOptions,
) {
  const refetchRef = useRef(refetch);
  refetchRef.current = refetch;
  const lastRefetchAt = useRef(0);
  const minIntervalMs = options?.minIntervalMs ?? 15_000;
  const minRef = useRef(minIntervalMs);
  minRef.current = minIntervalMs;

  useFocusEffect(
    useCallback(() => {
      const now = Date.now();
      if (now - lastRefetchAt.current < minRef.current) return;
      lastRefetchAt.current = now;
      void refetchRef.current();
    }, []),
  );
}
