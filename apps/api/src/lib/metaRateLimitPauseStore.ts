/**
 * Persists the shared Graph lead-read cooldown in `facebook_rate_limits`.
 * No new table: an API restart reads the same deadlines back into memory.
 */
import { facebookRateLimits } from "@propninja/db";
import { and, eq, like } from "drizzle-orm";
import { SINGLE_TENANT_ORG_ID } from "./constants.js";
import { db } from "./db.js";
import { logger } from "./logger.js";
import {
  metaPauseUntilMs,
  restoreMetaGraphPause,
  setMetaRateLimitPersistHooks,
} from "./metaRateLimitPause.js";
import { sanitizeDiagnosticMessage } from "./postgresErrorMeta.js";

const GLOBAL_ENDPOINT = "leadgen:global";
const PAGE_PREFIX = "leadgen:page:";
const RETRY_PREFIX = "leadgen:retry:";

const retryDeadlines = new Map<string, number>();
let loadPromise: Promise<void> | null = null;
let loadedAt = 0;

function safeLog(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return sanitizeDiagnosticMessage(message).slice(0, 180);
}

function pageEndpoint(pageId: string): string | null {
  if (!/^[A-Za-z0-9_]{1,80}$/.test(pageId)) return null;
  return `${PAGE_PREFIX}${pageId}`;
}

function retryEndpoint(webhookId: string): string | null {
  if (!/^[0-9a-f-]{36}$/i.test(webhookId)) return null;
  return `${RETRY_PREFIX}${webhookId}`;
}

async function upsertDeadline(endpoint: string, untilMs: number) {
  const seconds = Math.max(1, Math.ceil((untilMs - Date.now()) / 1000));
  const now = new Date();
  await db
    .insert(facebookRateLimits)
    .values({
      orgId: SINGLE_TENANT_ORG_ID,
      endpoint,
      callCount: 1,
      estimatedTimeToRegainAccess: seconds,
      windowStartedAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [facebookRateLimits.orgId, facebookRateLimits.endpoint],
      set: {
        estimatedTimeToRegainAccess: seconds,
        windowStartedAt: now,
        updatedAt: now,
      },
    });
}

async function loadFromDb() {
  const rows = await db
    .select({
      endpoint: facebookRateLimits.endpoint,
      windowStartedAt: facebookRateLimits.windowStartedAt,
      estimatedTimeToRegainAccess: facebookRateLimits.estimatedTimeToRegainAccess,
    })
    .from(facebookRateLimits)
    .where(
      and(
        eq(facebookRateLimits.orgId, SINGLE_TENANT_ORG_ID),
        like(facebookRateLimits.endpoint, "leadgen:%"),
      ),
    );

  const now = Date.now();
  let globalUntil = 0;
  const pages: Array<{ pageId: string; until: number }> = [];

  for (const row of rows) {
    const seconds =
      row.estimatedTimeToRegainAccess == null ? null : Number(row.estimatedTimeToRegainAccess);
    const until = metaPauseUntilMs(row.windowStartedAt, seconds, now);
    if (!until) continue;
    if (row.endpoint === GLOBAL_ENDPOINT) {
      globalUntil = until;
      continue;
    }
    if (row.endpoint.startsWith(PAGE_PREFIX)) {
      pages.push({ pageId: row.endpoint.slice(PAGE_PREFIX.length), until });
      continue;
    }
    if (row.endpoint.startsWith(RETRY_PREFIX)) {
      const webhookId = row.endpoint.slice(RETRY_PREFIX.length);
      const current = retryDeadlines.get(webhookId) ?? 0;
      if (until > current) retryDeadlines.set(webhookId, until);
    }
  }

  restoreMetaGraphPause(globalUntil, pages);
}

export async function ensureMetaRateLimitPauseLoaded(): Promise<void> {
  if (loadedAt && Date.now() - loadedAt < 15_000) return;
  if (!loadPromise) {
    loadPromise = loadFromDb()
      .then(() => {
        loadedAt = Date.now();
      })
      .catch((error: unknown) => {
        loadedAt = Date.now();
        logger.warn("Could not load the Meta Graph cooldown", { error: safeLog(error) });
      })
      .finally(() => {
        loadPromise = null;
      });
  }
  await loadPromise;
}

export function persistedRetryDeadline(webhookId: string): number {
  const until = retryDeadlines.get(webhookId) ?? 0;
  if (until <= Date.now()) {
    if (until) retryDeadlines.delete(webhookId);
    return 0;
  }
  return until;
}

export function rememberPersistedRetryDeadline(webhookId: string, untilMs: number) {
  const endpoint = retryEndpoint(webhookId);
  if (!endpoint || untilMs <= Date.now()) return;
  const current = retryDeadlines.get(webhookId) ?? 0;
  if (untilMs > current) retryDeadlines.set(webhookId, untilMs);
  void upsertDeadline(endpoint, untilMs).catch((error: unknown) => {
    logger.warn("Could not store a Meta lead retry deadline", { error: safeLog(error) });
  });
}

export function forgetPersistedRetryDeadline(webhookId: string) {
  retryDeadlines.delete(webhookId);
  const endpoint = retryEndpoint(webhookId);
  if (!endpoint) return;
  void db
    .delete(facebookRateLimits)
    .where(
      and(
        eq(facebookRateLimits.orgId, SINGLE_TENANT_ORG_ID),
        eq(facebookRateLimits.endpoint, endpoint),
      ),
    )
    .catch((error: unknown) => {
      logger.warn("Could not clear a Meta lead retry deadline", { error: safeLog(error) });
    });
}

/** Register database writes for pauses. Call once at API boot, not from tests. */
export function installMetaRateLimitPersistence() {
  setMetaRateLimitPersistHooks({
    saveGlobal(untilMs) {
      void upsertDeadline(GLOBAL_ENDPOINT, untilMs).catch((error: unknown) => {
        logger.warn("Could not store the Meta Graph cooldown", { error: safeLog(error) });
      });
    },
    savePage(pageId, untilMs) {
      const endpoint = pageEndpoint(pageId);
      if (!endpoint) return;
      void upsertDeadline(endpoint, untilMs).catch((error: unknown) => {
        logger.warn("Could not store an isolated Meta page cooldown", { error: safeLog(error) });
      });
    },
  });
}
