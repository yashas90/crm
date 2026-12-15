import { notifications } from "@propninja/db";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "../lib/db.js";
import { logger } from "../lib/logger.js";
import { sendPushNotification } from "../lib/pushNotifications.js";

export const NOTIFICATION_TYPES = {
  LEAD_ASSIGNED: "lead_assigned",
  LEADS_BULK_ASSIGNED: "leads_bulk_assigned",
  FOLLOWUP_DUE: "followup_due",
  FOLLOWUP_REMINDER: "followup_reminder",
  TASK_ASSIGNED: "task_assigned",
  TASK_DUE: "task_due",
  CALL_FOLLOWUP_SET: "call_followup_set",
  SITE_VISIT_REMINDER: "site_visit_reminder",
  SITE_VISIT_SCHEDULED: "site_visit_scheduled",
  SITE_VISIT_CHECKIN: "site_visit_checkin",
  SITE_VISIT_COMPLETED: "site_visit_completed",
  SITE_VISIT_NO_SHOW: "site_visit_no_show",
  SITE_VISIT_OVERDUE: "site_visit_overdue_checkin",
  SITE_VISIT_DEAL_CLOSED: "site_visit_deal_closed",
  COLD_LEADS_ALERT: "cold_leads_alert",
  DAILY_DIGEST: "daily_digest",
  NEW_AD_LEAD: "new_ad_lead",
  SITE_VISIT_CONFIRMED_BY_CLIENT: "site_visit_confirmed_by_client",
  CALLBACK_REQUESTED: "callback_requested",
  WHATSAPP_LEAD: "whatsapp_lead",
  SLA_BREACH: "sla_breach",
  TRACKING_ALERT: "tracking_alert",
  CONTACTS_ASSIGNED: "contacts_assigned",
  PENDING_CONTACTS: "pending_contacts_reminder",
  POOL_LOW: "pool_low",
  CALLBACK_DUE: "callback_due",
  CALLING_SUMMARY: "calling_daily_summary",
  INCENTIVE_CALCULATED: "incentive_calculated",
  INCENTIVE_APPROVED: "incentive_approved",
  INCENTIVE_REJECTED: "incentive_rejected",
  INCENTIVE_DISBURSED: "incentive_disbursed",
  INCENTIVE_PENDING_REMINDER: "incentive_pending_reminder",
  INCENTIVE_MONTH_END: "incentive_month_end",
  APPRAISAL_READY: "appraisal_ready",
  APPRAISAL_APPROVED: "appraisal_approved",
  APPRAISAL_REJECTED: "appraisal_rejected",
  SALARY_APPLIED: "salary_applied",
  LEADERBOARD_DEAL_CLOSED: "leaderboard_deal_closed",
  LEADERBOARD_BADGE: "leaderboard_badge",
  LEADERBOARD_MONTH_END: "leaderboard_month_end",
} as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[keyof typeof NOTIFICATION_TYPES];

function formatNotification(row: typeof notifications.$inferSelect) {
  return {
    id: row.id,
    userId: row.userId,
    type: row.type,
    payload: row.payload ?? {},
    isRead: row.isRead,
    createdAt: row.createdAt.toISOString(),
  };
}

function pushMessageFor(type: string, payload: Record<string, unknown>) {
  const leadName = typeof payload.leadName === "string" ? payload.leadName : "a lead";
  const assignedBy = typeof payload.assignedBy === "string" ? payload.assignedBy : "Someone";
  const taskTitle = typeof payload.taskTitle === "string" ? payload.taskTitle : "a task";
  const sourceLabel = typeof payload.sourceLabel === "string" ? payload.sourceLabel : "Meta";
  const campaignName =
    typeof payload.campaignName === "string" ? payload.campaignName : "your campaign";

  switch (type) {
    case NOTIFICATION_TYPES.LEAD_ASSIGNED:
      return {
        title: "Lead assigned",
        body: `${assignedBy} assigned you ${leadName}`,
      };
    case NOTIFICATION_TYPES.LEADS_BULK_ASSIGNED: {
      const count = typeof payload.count === "number" ? payload.count : 0;
      const label = count === 1 ? "1 lead" : `${count} leads`;
      return {
        title: "Leads assigned",
        body: `${assignedBy} assigned you ${label}`,
      };
    }
    case NOTIFICATION_TYPES.NEW_AD_LEAD:
      return {
        title: `New ${sourceLabel} lead`,
        body: `${leadName} from ${campaignName}`,
      };
    case NOTIFICATION_TYPES.FOLLOWUP_DUE:
      return {
        title: "Follow-up due",
        body: `Follow-up due for ${leadName}`,
      };
    case NOTIFICATION_TYPES.TASK_ASSIGNED:
      return {
        title: "Task assigned",
        body: `You were assigned: ${taskTitle}`,
      };
    case NOTIFICATION_TYPES.TASK_DUE:
      return {
        title: "Task due",
        body: typeof payload.message === "string" ? payload.message : `Due now: ${taskTitle}`,
      };
    case NOTIFICATION_TYPES.SLA_BREACH: {
      const days =
        typeof payload.daysSinceActivity === "number" ? payload.daysSinceActivity : undefined;
      return {
        title: "SLA breach",
        body:
          typeof payload.message === "string"
            ? payload.message
            : days != null
              ? `${leadName} inactive for ${days}+ days`
              : `${leadName} breached inactivity SLA`,
      };
    }
    case NOTIFICATION_TYPES.CONTACTS_ASSIGNED:
    case NOTIFICATION_TYPES.PENDING_CONTACTS:
    case NOTIFICATION_TYPES.POOL_LOW:
    case NOTIFICATION_TYPES.CALLBACK_DUE:
    case NOTIFICATION_TYPES.CALLING_SUMMARY:
      return {
        title: typeof payload.title === "string" ? payload.title : "PropNinja",
        body: typeof payload.message === "string" ? payload.message : "You have a new notification",
      };
    case NOTIFICATION_TYPES.TRACKING_ALERT: {
      const agentName = typeof payload.agentName === "string" ? payload.agentName : "Agent";
      const title = typeof payload.title === "string" ? payload.title : "Tracking alert";
      const message =
        typeof payload.message === "string" ? payload.message : `${agentName} tracking issue`;
      return { title: `Tracking: ${title}`, body: `${agentName} — ${message}` };
    }
    case NOTIFICATION_TYPES.SITE_VISIT_SCHEDULED:
    case NOTIFICATION_TYPES.SITE_VISIT_REMINDER:
    case NOTIFICATION_TYPES.SITE_VISIT_CHECKIN:
    case NOTIFICATION_TYPES.SITE_VISIT_COMPLETED:
    case NOTIFICATION_TYPES.SITE_VISIT_NO_SHOW:
    case NOTIFICATION_TYPES.SITE_VISIT_OVERDUE:
    case NOTIFICATION_TYPES.SITE_VISIT_DEAL_CLOSED:
      return {
        title: typeof payload.title === "string" ? payload.title : "Site visit",
        body: typeof payload.message === "string" ? payload.message : "Site visit update",
      };
    case NOTIFICATION_TYPES.CALL_FOLLOWUP_SET:
      return {
        title: "Follow-up scheduled",
        body:
          typeof payload.message === "string"
            ? payload.message
            : `Reminder set: Call back ${leadName}`,
      };
    case NOTIFICATION_TYPES.CALLBACK_REQUESTED:
      return {
        title: "Call me back",
        body:
          typeof payload.message === "string"
            ? payload.message
            : `${leadName} requested a callback on WhatsApp`,
      };
    case "tcf_submitted":
    case "tcf_reviewed":
      return {
        title: typeof payload.title === "string" ? payload.title : "Transaction closure",
        body: typeof payload.message === "string" ? payload.message : "A TCF needs attention",
      };
    case NOTIFICATION_TYPES.INCENTIVE_CALCULATED:
    case NOTIFICATION_TYPES.INCENTIVE_APPROVED:
    case NOTIFICATION_TYPES.INCENTIVE_REJECTED:
    case NOTIFICATION_TYPES.INCENTIVE_DISBURSED:
    case NOTIFICATION_TYPES.INCENTIVE_PENDING_REMINDER:
    case NOTIFICATION_TYPES.INCENTIVE_MONTH_END:
    case NOTIFICATION_TYPES.APPRAISAL_READY:
    case NOTIFICATION_TYPES.APPRAISAL_APPROVED:
    case NOTIFICATION_TYPES.APPRAISAL_REJECTED:
    case NOTIFICATION_TYPES.SALARY_APPLIED:
    case NOTIFICATION_TYPES.LEADERBOARD_DEAL_CLOSED:
    case NOTIFICATION_TYPES.LEADERBOARD_BADGE:
    case NOTIFICATION_TYPES.LEADERBOARD_MONTH_END:
      return {
        title: typeof payload.title === "string" ? payload.title : "PropNinja",
        body: typeof payload.message === "string" ? payload.message : "You have a new notification",
      };
    case "meta_page_attention":
      return {
        title: typeof payload.title === "string" ? payload.title : "Meta page needs reconnection",
        body:
          typeof payload.message === "string"
            ? payload.message
            : "A Facebook page needs reconnection.",
      };
    default:
      return {
        title: "PropNinja",
        body: "You have a new notification",
      };
  }
}

function pushDataFor(type: string, payload: Record<string, unknown>) {
  const data: Record<string, unknown> = { type };
  if (typeof payload.leadId === "string") data.leadId = payload.leadId;
  if (typeof payload.taskId === "string") data.taskId = payload.taskId;
  if (typeof payload.siteVisitId === "string") data.siteVisitId = payload.siteVisitId;
  return data;
}

export function createNotificationService(db: Database) {
  return {
    async createNotification(
      userId: string,
      type: NotificationType | string,
      payload: Record<string, unknown>,
      options?: { push?: boolean },
    ) {
      try {
        const [row] = await db.insert(notifications).values({ userId, type, payload }).returning();
        if (row && options?.push !== false) {
          const { title, body } = pushMessageFor(type, payload);
          void sendPushNotification(db, userId, title, body, pushDataFor(type, payload)).catch(
            (error) => {
              logger.error("Push notification failed", {
                userId,
                type,
                message: error instanceof Error ? error.message : String(error),
              });
            },
          );
        }
        return row ? formatNotification(row) : null;
      } catch (error) {
        logger.error("Failed to create notification", {
          userId,
          type,
          message: error instanceof Error ? error.message : String(error),
        });
        return null;
      }
    },

    async listNotifications(userId: string, limit = 50) {
      const rows = await db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, userId))
        .orderBy(desc(notifications.createdAt))
        .limit(limit);

      return rows.map(formatNotification);
    },

    async countUnread(userId: string) {
      const [row] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(notifications)
        .where(and(eq(notifications.userId, userId), eq(notifications.isRead, false)));

      return row?.count ?? 0;
    },

    async markAsRead(userId: string, ids: string[]) {
      if (ids.length === 0) return 0;

      const updated = await db
        .update(notifications)
        .set({ isRead: true })
        .where(and(eq(notifications.userId, userId), inArray(notifications.id, ids)))
        .returning({ id: notifications.id });

      return updated.length;
    },

    async hasFollowupNotification(
      userId: string,
      leadId: string,
      nextFollowupAt: string,
      type: NotificationType | string = NOTIFICATION_TYPES.FOLLOWUP_DUE,
    ) {
      const [row] = await db
        .select({ id: notifications.id })
        .from(notifications)
        .where(
          and(
            eq(notifications.userId, userId),
            eq(notifications.type, type),
            sql`${notifications.payload}->>'leadId' = ${leadId}`,
            sql`${notifications.payload}->>'nextFollowupAt' = ${nextFollowupAt}`,
          ),
        )
        .limit(1);

      return Boolean(row);
    },

    async hasSlaBreachNotification(userId: string, leadId: string) {
      const [row] = await db
        .select({ id: notifications.id })
        .from(notifications)
        .where(
          and(
            eq(notifications.userId, userId),
            eq(notifications.type, NOTIFICATION_TYPES.SLA_BREACH),
            sql`${notifications.payload}->>'leadId' = ${leadId}`,
          ),
        )
        .limit(1);

      return Boolean(row);
    },

    async hasTaskDueNotification(userId: string, taskId: string, dueAt: string) {
      const [row] = await db
        .select({ id: notifications.id })
        .from(notifications)
        .where(
          and(
            eq(notifications.userId, userId),
            eq(notifications.type, NOTIFICATION_TYPES.TASK_DUE),
            sql`${notifications.payload}->>'taskId' = ${taskId}`,
            sql`${notifications.payload}->>'dueAt' = ${dueAt}`,
          ),
        )
        .limit(1);

      return Boolean(row);
    },
  };
}

export type NotificationService = ReturnType<typeof createNotificationService>;
