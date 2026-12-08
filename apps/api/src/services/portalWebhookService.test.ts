import { randomUUID } from "node:crypto";
import { leadActivities, leads, portalWebhooks } from "@propninja/db";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import { db } from "../lib/db.js";
import { resetRateLimitStoreForTests } from "../lib/rateLimitStore.js";
import { createPortalWebhookService } from "./portalWebhookService.js";

const hasDatabase = Boolean(process.env.DATABASE_URL);

function isMissingPortalWebhooksTable(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: string; cause?: { code?: string } };
  return err.code === "42P01" || err.cause?.code === "42P01";
}

describe("portalWebhookService", () => {
  const service = createPortalWebhookService(db);
  let webhookToken: string;
  let webhookId: string;
  let phoneLocal = "";
  let phoneE164 = "";

  beforeEach(async ({ skip }) => {
    if (!hasDatabase) {
      skip();
      return;
    }

    resetRateLimitStoreForTests();
    phoneLocal = `9${String(Date.now()).slice(-9)}`;
    phoneE164 = `+91${phoneLocal}`;
    webhookToken = randomUUID();
    try {
      const [row] = await db
        .insert(portalWebhooks)
        .values({
          portalName: "99acres",
          webhookToken,
          fieldMapping: {
            name: "sender_name",
            phone: "sender_phone",
            email: "sender_email",
            message: "message",
            projectInterest: "property_name",
          },
          isActive: true,
        })
        .returning();
      webhookId = row!.id;
    } catch (error) {
      if (isMissingPortalWebhooksTable(error)) {
        skip();
        return;
      }
      throw error;
    }
  });

  afterEach(async ({ skip }) => {
    if (!hasDatabase) {
      skip();
      return;
    }

    const [created] = await db
      .select({ id: leads.id })
      .from(leads)
      .where(eq(leads.phone, phoneE164))
      .limit(1);
    if (created) {
      await db.delete(leadActivities).where(eq(leadActivities.leadId, created.id));
      await db.delete(leads).where(eq(leads.id, created.id));
    }
    if (webhookId) {
      await db.delete(portalWebhooks).where(eq(portalWebhooks.id, webhookId));
    }
    resetRateLimitStoreForTests();
  });

  it("ingests a valid portal payload into a lead", async ({ skip }) => {
    if (!hasDatabase) {
      skip();
      return;
    }

    const webhook = await service.getByToken(webhookToken);
    expect(webhook).toBeTruthy();

    const result = await service.ingestFromWebhook(webhook!, {
      sender_name: "Portal Lead",
      sender_phone: phoneLocal,
      sender_email: "portal@example.com",
      message: "Need callback",
      property_name: "Tower A",
    });

    expect(result.received).toBe(true);
    expect(result.leadId).toBeTruthy();

    const [lead] = await db.select().from(leads).where(eq(leads.id, result.leadId!)).limit(1);
    expect(lead?.firstName).toBe("Portal");
    expect(lead?.phone).toBe(phoneE164);
    expect(lead?.leadSource).toBe("99 Acres");
    expect(lead?.orgId).toBe(SINGLE_TENANT_ORG_ID);
  });

  it("merges duplicate phone numbers", async ({ skip }) => {
    if (!hasDatabase) {
      skip();
      return;
    }

    const webhook = await service.getByToken(webhookToken);
    const payload = {
      sender_name: "Portal Lead",
      sender_phone: phoneLocal,
      message: "First inquiry",
      property_name: "Tower A",
    };

    const first = await service.ingestFromWebhook(webhook!, payload);
    const second = await service.ingestFromWebhook(webhook!, {
      ...payload,
      sender_name: "Portal Lead Updated",
      message: "Second inquiry",
    });

    expect(second.leadId).toBe(first.leadId);

    const [lead] = await db.select().from(leads).where(eq(leads.id, first.leadId!)).limit(1);
    expect(lead?.firstName).toBe("Portal");
    expect(lead?.notes).toBe("Second inquiry");
  });

  it("rejects invalid Indian phone numbers", async ({ skip }) => {
    if (!hasDatabase) {
      skip();
      return;
    }

    const webhook = await service.getByToken(webhookToken);

    await expect(
      service.ingestFromWebhook(webhook!, {
        sender_name: "Bad Phone",
        sender_phone: "5123456789",
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
});
