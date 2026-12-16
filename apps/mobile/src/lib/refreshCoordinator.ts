/**
 * One in-flight cycle per key. A second trigger for the same key joins the
 * cycle that is already running instead of starting another request storm.
 */
const cycles = new Map<string, Promise<unknown>>();

export function runRefreshCycle<T>(key: string, work: () => Promise<T>): Promise<T> {
  const existing = cycles.get(key);
  if (existing) return existing as Promise<T>;
  const cycle = Promise.resolve()
    .then(work)
    .finally(() => {
      if (cycles.get(key) === cycle) cycles.delete(key);
    });
  cycles.set(key, cycle);
  return cycle;
}

export function resetRefreshCyclesForTests(): void {
  cycles.clear();
}
