import { useEffect, useState } from "react";

/** Turns a wait that never finishes into a recoverable timeout. */
export function useBoundedWait(active: boolean, ms = 15_000, attempt = 0) {
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    if (!active) {
      setTimedOut(false);
      return;
    }
    const timer = setTimeout(() => setTimedOut(true), ms);
    return () => clearTimeout(timer);
  }, [active, attempt, ms]);

  return timedOut;
}
