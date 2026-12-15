/** Skip scheduled Graph lead pulls after Meta rate-limits us. Webhooks keep their own retry. */
const MIN_PAUSE_MS = 60_000;
const MAX_PAUSE_MS = 15 * 60 * 1000;

let pausedUntil = 0;

export function pauseMetaGraphPull(ms = 5 * 60 * 1000) {
  const bounded = Math.min(Math.max(ms, MIN_PAUSE_MS), MAX_PAUSE_MS);
  const until = Date.now() + bounded;
  if (until > pausedUntil) pausedUntil = until;
}

export function metaGraphPullPaused(): boolean {
  return Date.now() < pausedUntil;
}

export function metaGraphPullPausedMs(): number {
  return Math.max(0, pausedUntil - Date.now());
}

/** Test-only reset. */
export function resetMetaGraphPullPause() {
  pausedUntil = 0;
}
