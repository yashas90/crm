import { auditLogs, organizations, users } from "@propninja/db";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import type { Database } from "../lib/db.js";
import { badRequest, conflict } from "../lib/errors.js";
import {
  DEFAULT_HIERARCHY_SETTINGS,
  type HierarchyMember,
  type ReportingHierarchySettings,
  resolveReportingScope,
  validateReportingAssignment,
} from "../lib/orgHierarchy.js";
import { logAudit } from "./auditService.js";

const HIERARCHY_KEY = "reportingHierarchy";

type HierarchyRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  reportingToId: string | null;
  generalManagerId: string | null;
  orgId: string;
  createdAt: Date;
};

function asMembers(rows: HierarchyRow[]): HierarchyMember[] {
  return rows.map((row) => ({
    id: row.id,
    role: row.role,
    isActive: row.isActive,
    reportingToId: row.reportingToId,
    generalManagerId: row.generalManagerId,
    orgId: row.orgId,
  }));
}

function readSettings(raw: unknown): ReportingHierarchySettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_HIERARCHY_SETTINGS };
  const value = raw as Record<string, unknown>;
  const mode = value.mode === "explicit" ? "explicit" : "legacy_single_manager";
  const legacyManagerId = typeof value.legacyManagerId === "string" ? value.legacyManagerId : null;
  return { mode, legacyManagerId };
}

export function createReportingHierarchyService(db: Database) {
  async function loadRows() {
    return db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        isActive: users.isActive,
        reportingToId: users.reportingToId,
        generalManagerId: users.generalManagerId,
        orgId: users.orgId,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.orgId, SINGLE_TENANT_ORG_ID));
  }

  async function loadSettings(): Promise<ReportingHierarchySettings> {
    const [org] = await db
      .select({ settings: organizations.settings })
      .from(organizations)
      .where(eq(organizations.id, SINGLE_TENANT_ORG_ID))
      .limit(1);
    const bag = (org?.settings ?? {}) as Record<string, unknown>;
    return readSettings(bag[HIERARCHY_KEY]);
  }

  async function writeSettings(
    settings: ReportingHierarchySettings & { activatedAt?: string; activatedBy?: string },
  ) {
    const [org] = await db
      .select({ settings: organizations.settings })
      .from(organizations)
      .where(eq(organizations.id, SINGLE_TENANT_ORG_ID))
      .limit(1);
    if (!org) throw badRequest("Organization was not found");
    const bag = { ...((org.settings ?? {}) as Record<string, unknown>) };
    bag[HIERARCHY_KEY] = settings;
    await db
      .update(organizations)
      .set({ settings: bag })
      .where(eq(organizations.id, SINGLE_TENANT_ORG_ID));
  }

  return {
    async visibleUserIds(viewerId: string, viewerRole: string) {
      const [rows, settings] = await Promise.all([loadRows(), loadSettings()]);
      return resolveReportingScope({
        viewerId,
        viewerRole,
        members: asMembers(rows),
        settings,
      }).userIds;
    },

    async getState() {
      const [rows, settings] = await Promise.all([loadRows(), loadSettings()]);
      const byId = new Map(rows.map((row) => [row.id, row]));
      const managers = rows.filter((row) => row.role === "manager");
      const employees = rows.filter((row) => row.role === "agent");
      const audit = await db
        .select({
          id: auditLogs.id,
          action: auditLogs.action,
          entityId: auditLogs.entityId,
          entityName: auditLogs.entityName,
          metadata: auditLogs.metadata,
          createdAt: auditLogs.createdAt,
          actorName: users.name,
        })
        .from(auditLogs)
        .innerJoin(users, eq(auditLogs.userId, users.id))
        .where(
          and(
            eq(auditLogs.entityType, "user"),
            inArray(auditLogs.action, [
              "REPORTING_RELATIONSHIP_CHANGED",
              "REPORTING_HIERARCHY_ACTIVATED",
            ]),
          ),
        )
        .orderBy(desc(auditLogs.createdAt))
        .limit(50);

      return {
        mode: settings.mode,
        legacyManagerId: settings.legacyManagerId,
        managers: managers.map((manager) => ({
          id: manager.id,
          name: manager.name,
          email: manager.email,
          isActive: manager.isActive,
          reportingToId: manager.reportingToId,
          reportingToName: manager.reportingToId
            ? (byId.get(manager.reportingToId)?.name ?? null)
            : null,
          teamSize: employees.filter(
            (employee) =>
              employee.reportingToId === manager.id || employee.generalManagerId === manager.id,
          ).length,
        })),
        employees: employees.map((employee) => ({
          id: employee.id,
          name: employee.name,
          email: employee.email,
          isActive: employee.isActive,
          reportingToId: employee.reportingToId,
          reportingToName: employee.reportingToId
            ? (byId.get(employee.reportingToId)?.name ?? null)
            : null,
        })),
        unassignedCount: employees.filter(
          (employee) => !employee.reportingToId && !employee.generalManagerId,
        ).length,
        audit: audit.map((row) => ({
          id: row.id,
          action: row.action,
          entityId: row.entityId,
          entityName: row.entityName,
          metadata: row.metadata,
          createdAt: row.createdAt.toISOString(),
          actorName: row.actorName,
        })),
      };
    },

    async assign(actorId: string, userIds: string[], reportingToId: string | null) {
      const rows = await loadRows();
      const members = asMembers(rows);
      const unique = [...new Set(userIds)];
      for (const userId of unique) {
        const message = validateReportingAssignment(members, userId, reportingToId);
        if (message) throw badRequest(message);
      }

      const byId = new Map(rows.map((row) => [row.id, row]));
      await db.transaction(async (tx) => {
        for (const userId of unique) {
          await tx
            .update(users)
            .set({ reportingToId, generalManagerId: null })
            .where(and(eq(users.id, userId), eq(users.orgId, SINGLE_TENANT_ORG_ID)));
        }
      });

      for (const userId of unique) {
        const previous = byId.get(userId);
        await logAudit(db, {
          userId: actorId,
          action: "REPORTING_RELATIONSHIP_CHANGED",
          entityType: "user",
          entityId: userId,
          entityName: previous?.name ?? null,
          metadata: {
            fromReportingToId: previous?.reportingToId ?? null,
            toReportingToId: reportingToId,
            fromGeneralManagerId: previous?.generalManagerId ?? null,
            toGeneralManagerId: null,
          },
        });
      }

      return { updated: unique.length };
    },

    async activate(actorId: string) {
      const settings = await loadSettings();
      if (settings.mode === "explicit") return settings;
      const next = {
        mode: "explicit" as const,
        legacyManagerId: settings.legacyManagerId,
        activatedAt: new Date().toISOString(),
        activatedBy: actorId,
      };
      await writeSettings(next);
      await logAudit(db, {
        userId: actorId,
        action: "REPORTING_HIERARCHY_ACTIVATED",
        entityType: "user",
        entityId: actorId,
        metadata: { previousMode: settings.mode },
      });
      return next;
    },

    /**
     * When a second manager becomes active, remember the earliest manager so
     * unassigned employees stay on that team until an admin activates the
     * permanent hierarchy. This does not write reporting_to_id.
     */
    async pinLegacyManagerIfNeeded() {
      const settings = await loadSettings();
      if (settings.mode === "explicit" || settings.legacyManagerId) return;
      const active = await db
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.orgId, SINGLE_TENANT_ORG_ID),
            eq(users.role, "manager"),
            eq(users.isActive, true),
          ),
        )
        .orderBy(asc(users.createdAt));
      if (active.length < 2) return;
      const earliest = active[0];
      if (!earliest) return;
      await writeSettings({
        mode: "legacy_single_manager",
        legacyManagerId: earliest.id,
      });
    },

    async releaseManagerReports(input: {
      managerId: string;
      actorId: string;
      disposition: "unassign" | "reassign" | undefined;
      reassignToId?: string | null;
    }) {
      const rows = await loadRows();
      const reports = rows.filter(
        (row) => row.reportingToId === input.managerId || row.generalManagerId === input.managerId,
      );
      if (reports.length === 0) return { moved: 0 };

      if (input.disposition === "unassign") {
        await this.assign(
          input.actorId,
          reports.map((row) => row.id),
          null,
        );
        return { moved: reports.length };
      }

      if (input.disposition === "reassign" && input.reassignToId) {
        if (input.reassignToId === input.managerId) {
          throw badRequest("Choose a different active manager");
        }
        await this.assign(
          input.actorId,
          reports.map((row) => row.id),
          input.reassignToId,
        );
        return { moved: reports.length };
      }

      throw conflict(
        "This manager still has reporting employees. Unassign them or move them to another active manager before deactivating.",
        "REPORTS_NEED_REASSIGNMENT",
      );
    },

    validateMemberAssignment(
      members: HierarchyMember[],
      subjectId: string,
      managerId: string | null,
    ) {
      const message = validateReportingAssignment(members, subjectId, managerId);
      if (message) throw badRequest(message);
    },

    async assertAssignment(subjectId: string, reportingToId: string | null) {
      const rows = await loadRows();
      const message = validateReportingAssignment(asMembers(rows), subjectId, reportingToId);
      if (message) throw badRequest(message);
    },

    async assertNewAssignment(role: string, reportingToId: string | null) {
      if (!reportingToId) return;
      const rows = await loadRows();
      const syntheticId = "00000000-0000-4000-8000-000000000000";
      const message = validateReportingAssignment(
        [
          ...asMembers(rows),
          {
            id: syntheticId,
            role,
            isActive: true,
            reportingToId: null,
            generalManagerId: null,
            orgId: SINGLE_TENANT_ORG_ID,
          },
        ],
        syntheticId,
        reportingToId,
      );
      if (message) throw badRequest(message);
    },
  };
}
