import {
  MetaGraphApiError,
  isMetaPageAccessError,
  isMetaRateLimitError,
} from "./metaGraphClient.js";
import { MetaGraphCooldownError } from "./metaRateLimitPause.js";
import { extractPostgresErrorMetaFromChain } from "./postgresErrorMeta.js";

export const PERMANENT_META_FAILURE_PREFIX = "permanent ";

export type MetaLeadFailureKind =
  | "temporary_provider"
  | "rate_limit"
  | "permanent_authorization"
  | "permanent_validation"
  | "database_constraint";

export type MetaLeadFailure = {
  kind: MetaLeadFailureKind;
  permanent: boolean;
  /** Safe to store. No query text, phone, or token. */
  summary: string;
};

const TEMPORARY_SQLSTATE = new Set([
  "40001",
  "40P01",
  "53300",
  "55P03",
  "57P01",
  "57P03",
  "08000",
  "08001",
  "08003",
  "08006",
]);
const CALLING_DATA_OVERLAP = "phone still in calling data";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error ?? "");
}

function walk(error: unknown): unknown[] {
  const seen = new Set<unknown>();
  const chain: unknown[] = [];
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    chain.push(current);
    current = "cause" in current ? (current as { cause: unknown }).cause : undefined;
  }
  return chain;
}

export function isPermanentMetaFailureMessage(errorMessage: string | null | undefined): boolean {
  return (errorMessage ?? "").startsWith(PERMANENT_META_FAILURE_PREFIX);
}

/**
 * Separates a Meta ingest failure that can succeed later from one that will
 * fail the same way on every retry. The calling-data overlap is the trigger
 * `leads_no_calling_data_overlap`, which raises 23514 with
 * "phone still in calling data" and has no constraint name.
 */
export function classifyMetaLeadFailure(error: unknown): MetaLeadFailure {
  for (const item of walk(error)) {
    if (item instanceof MetaGraphCooldownError || isMetaRateLimitError(item)) {
      return { kind: "rate_limit", permanent: false, summary: "Graph rate limit" };
    }
    if (isMetaPageAccessError(item)) {
      return {
        kind: "permanent_authorization",
        permanent: true,
        summary: "permanent authorization: the page token cannot read this lead",
      };
    }
  }

  const dbError = extractPostgresErrorMetaFromChain(error);
  const text = walk(error)
    .map((item) => messageOf(item))
    .join(" ");
  if (text.includes(CALLING_DATA_OVERLAP) || dbError?.code === "23514") {
    const overlap = text.includes(CALLING_DATA_OVERLAP);
    return {
      kind: "database_constraint",
      permanent: true,
      summary: overlap
        ? "permanent database constraint: phone still in calling data (23514 leads_no_calling_data_overlap)"
        : `permanent database constraint: ${dbError?.constraint ?? dbError?.code ?? "23514"}`,
    };
  }
  if (dbError && TEMPORARY_SQLSTATE.has(dbError.code ?? "")) {
    return {
      kind: "temporary_provider",
      permanent: false,
      summary: "temporary database contention",
    };
  }
  if (dbError?.code === "23505" || dbError?.code === "23502" || dbError?.code === "23503") {
    return {
      kind: "database_constraint",
      permanent: true,
      summary: `permanent database constraint: ${dbError.constraint ?? dbError.code}`,
    };
  }
  if (/timeout|ECONNRESET|ECONNREFUSED|socket hang up|fetch failed/i.test(text)) {
    return {
      kind: "temporary_provider",
      permanent: false,
      summary: "temporary provider connection",
    };
  }
  if (error instanceof MetaGraphApiError) {
    return { kind: "temporary_provider", permanent: false, summary: "temporary Graph failure" };
  }
  return { kind: "temporary_provider", permanent: false, summary: "temporary ingest failure" };
}
