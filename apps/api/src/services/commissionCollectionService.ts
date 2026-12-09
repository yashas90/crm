import { sql } from "drizzle-orm";
import { sqlRows } from "../lib/contactPool/sql.js";
import type { Database } from "../lib/db.js";
import { badRequest, conflict, forbidden } from "../lib/errors.js";
import type { AuthUser } from "../middleware/auth.js";

function causes(error: unknown) {
  const seen = new Set<unknown>();
  const chain: object[] = [];
  let current = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    chain.push(current);
    current = "cause" in current ? (current as { cause?: unknown }).cause : undefined;
  }
  return chain;
}

function stateOf(error: unknown) {
  for (const item of causes(error)) {
    if ("code" in item && typeof item.code === "string") return item.code;
  }
  return "";
}

function errorText(error: unknown) {
  return causes(error)
    .map((item) => ("message" in item && typeof item.message === "string" ? item.message : ""))
    .join("\n");
}

function day(value: unknown) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function sameAmount(stored: unknown, amount: number) {
  return Math.round(Number(stored) * 100) === Math.round(amount * 100);
}

export async function recordCollection(
  db: Database,
  actor: AuthUser,
  input: { tcfId: string; amountRs: number; collectedOn: string; idempotencyKey: string },
) {
  if (actor.role !== "admin") throw forbidden("You cannot record a collection");
  const key = input.idempotencyKey;
  if (key !== key.trim() || key.length < 1 || key.length > 128) {
    throw badRequest("Collection was not recorded");
  }
  if (!Number.isFinite(input.amountRs) || input.amountRs <= 0) {
    throw badRequest("Collection was not recorded");
  }
  const recorded = {
    tcfId: input.tcfId,
    amountRs: input.amountRs.toFixed(2),
    collectedOn: input.collectedOn,
    replay: false,
  };
  try {
    const inserted = sqlRows(
      await db.execute(sql`
        insert into commission_collections (
          org_id, tcf_id, amount_rs, collected_on, idempotency_key, created_by
        ) values (
          ${actor.orgId}::uuid, ${input.tcfId}::uuid, ${input.amountRs},
          ${input.collectedOn}::date, ${key}, ${actor.id}::uuid
        )
        returning id
      `),
    );
    return { ...recorded, id: String(inserted[0]?.id), replay: false };
  } catch (error) {
    const code = stateOf(error);
    const message = errorText(error);
    if (code === "P9002" || message.includes("collection conflict")) {
      throw conflict("Collection conflict");
    }
    if (code === "P9001" || code === "23505" || message.includes("collection replay")) {
      const existing = sqlRows(
        await db.execute(sql`
          select id, tcf_id, amount_rs::text as amount_rs, collected_on
          from commission_collections
          where org_id = ${actor.orgId}::uuid and idempotency_key = ${key}
        `),
      );
      const row = existing[0];
      if (
        !row ||
        String(row.tcf_id) !== input.tcfId ||
        !sameAmount(row.amount_rs, input.amountRs) ||
        day(row.collected_on) !== input.collectedOn
      ) {
        throw conflict("Collection conflict");
      }
      return { ...recorded, id: String(row.id), replay: true };
    }
    if (message.includes("historical collection requires reconciliation")) {
      throw badRequest("Historical collection requires reconciliation");
    }
    if (message.includes("collection exceeds")) {
      throw badRequest("Collection exceeds the closure");
    }
    throw badRequest("Collection was not recorded");
  }
}
