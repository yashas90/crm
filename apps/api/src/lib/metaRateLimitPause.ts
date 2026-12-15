/**
 * Shared Graph lead-read cooldown.
 *
 * Account rate limits pause every lead-reading path together. An inaccessible
 * page is paused on its own so the other pages can keep receiving leads.
 * Webhook rows stay stored; this only stops Graph reads.
 * The in-memory clocks are restored from `facebook_rate_limits` after a restart.
 */
const MIN_PAUSE_MS = 60_000;
const MAX_PAUSE_MS = 15 * 60 * 1000;

let pausedUntil = 0;
const isolatedPages = new Map<string, number>();

type PauseHooks = {
  saveGlobal(untilMs: number): void;
  savePage(pageId: string, untilMs: number): void;
};

let hooks: PauseHooks | null = null;

export class MetaGraphCooldownError extends Error {
  constructor(message = "Graph lead reads are in cooldown") {
    super(message);
    this.name = "MetaGraphCooldownError";
  }
}

export function setMetaRateLimitPersistHooks(next: PauseHooks | null) {
  hooks = next;
}

function boundedPauseMs(ms: number): number {
  return Math.min(Math.max(ms, MIN_PAUSE_MS), MAX_PAUSE_MS);
}

export function pauseMetaGraphPull(ms = 5 * 60 * 1000) {
  const until = Date.now() + boundedPauseMs(ms);
  if (until > pausedUntil) {
    pausedUntil = until;
    hooks?.saveGlobal(pausedUntil);
  }
}

export function metaGraphPullPaused(): boolean {
  return Date.now() < pausedUntil;
}

export function metaGraphPullPausedMs(): number {
  return Math.max(0, pausedUntil - Date.now());
}

/** Stop Graph reads for one page without pausing the rest. */
export function isolateMetaPage(pageId: string, ms = 15 * 60 * 1000) {
  if (!pageId) return;
  const until = Date.now() + boundedPauseMs(ms);
  const current = isolatedPages.get(pageId) ?? 0;
  if (until > current) {
    isolatedPages.set(pageId, until);
    hooks?.savePage(pageId, until);
  }
}

export function metaPageIsolated(pageId: string | null | undefined): boolean {
  if (!pageId) return false;
  const until = isolatedPages.get(pageId) ?? 0;
  if (until <= Date.now()) {
    if (until) isolatedPages.delete(pageId);
    return false;
  }
  return true;
}

/** True when this lead read must not call Graph. */
export function metaLeadReadPaused(pageId?: string | null): boolean {
  return metaGraphPullPaused() || metaPageIsolated(pageId);
}

/** Absolute deadline still in the future, or 0. Used when restoring a stored pause. */
export function metaPauseUntilMs(
  windowStartedAt: Date,
  estimatedSeconds: number | null,
  now = Date.now(),
): number {
  if (estimatedSeconds == null || estimatedSeconds <= 0) return 0;
  const until = windowStartedAt.getTime() + estimatedSeconds * 1000;
  return until > now ? until : 0;
}

/** Apply deadlines loaded from the database. Never shortens an in-memory pause. */
export function restoreMetaGraphPause(
  globalUntil: number,
  pages: Array<{ pageId: string; until: number }>,
) {
  if (globalUntil > pausedUntil) pausedUntil = globalUntil;
  for (const page of pages) {
    const current = isolatedPages.get(page.pageId) ?? 0;
    if (page.until > current) isolatedPages.set(page.pageId, page.until);
  }
}

/** Test-only reset. */
export function resetMetaGraphPullPause() {
  pausedUntil = 0;
  isolatedPages.clear();
}
