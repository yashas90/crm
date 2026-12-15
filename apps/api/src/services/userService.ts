import {
  auditLogs,
  facebookForms,
  leadAssignmentRules,
  leads,
  projects,
  siteVisits,
  tasks,
  userRoles,
  users,
  whatsappCampaigns,
  whatsappLeads,
} from "@propninja/db";
import { and, asc, desc, eq, ilike, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { SINGLE_TENANT_ORG_ID } from "../lib/constants.js";
import { toCsv } from "../lib/csv.js";
import type { Database } from "../lib/db.js";
import { deriveUsernameFromEmail } from "../lib/deriveUsername.js";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors.js";
import {
  assertCanRemoveAdminPrivileges,
  countActiveAdmins,
  isLastActiveAdmin,
  isRemovingAdminPrivileges,
} from "../lib/lastAdminGuard.js";
import { hashPassword } from "../lib/password.js";
import { validatePasswordPolicy } from "../lib/passwordPolicy.js";
import { defaultRoleLabel } from "../lib/role-mapping.js";
import type {
  CreateUserInput,
  DeleteUserInput,
  ListUsersQuery,
  ResetUserPasswordInput,
  UpdateUserInput,
  UserExportQuery,
  UserScopeCountsQuery,
} from "../lib/validators/users.js";
import type { AuthUser } from "../middleware/auth.js";
import { leadService } from "../services/leadService.js";
import { setUserPassword } from "../services/passwordHistoryService.js";
import { revokeAllUserSessions } from "../services/tokenRevocationService.js";
import { releaseBlockingUserReferences } from "../services/userDeleteReferences.js";
import { createReportingHierarchyService } from "./reportingHierarchyService.js";
type UserRow = typeof users.$inferSelect;

function toPublicUser(row: UserRow, activeAdminCount?: number) {
  const { passwordHash: _passwordHash, ...publicUser } = row;
  return {
    ...publicUser,
    isLastAdmin:
      activeAdminCount !== undefined ? isLastActiveAdmin(row, activeAdminCount) : undefined,
  };
}

function resolveDisplayName(input: {
  name?: string;
  firstName?: string;
  lastName?: string;
  username: string;
}) {
  if (input.name?.trim()) return input.name.trim();
  const fromParts = [input.firstName, input.lastName].filter(Boolean).join(" ").trim();
  return fromParts || input.username;
}

function trimOptional(value: string | null | undefined) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function isForeignKeyError(err: unknown): boolean {
  return postgresField(err, "code") === "23503";
}

function postgresField(err: unknown, field: string): string | undefined {
  const seen = new Set<unknown>();
  let current: unknown = err;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const record = current as Record<string, unknown>;
    const value = record[field];
    if (typeof value === "string" && value.trim()) return value.trim();
    current = record.cause;
  }
  return undefined;
}

async function moveOwnedRows(
  ids: string[],
  targetIds: string[],
  apply: (targetId: string, bucket: string[]) => Promise<unknown>,
) {
  if (ids.length === 0 || targetIds.length === 0) return;
  const buckets = new Map<string, string[]>();
  ids.forEach((rowId, index) => {
    const targetId = targetIds[index % targetIds.length]!;
    const bucket = buckets.get(targetId) ?? [];
    bucket.push(rowId);
    buckets.set(targetId, bucket);
  });
  for (const [targetId, bucket] of buckets) {
    await apply(targetId, bucket);
  }
}

/**
 * Move work still pointing at the user, then drop their name from assignee pools
 * and audit labels. Called immediately before the user row is deleted.
 */
async function detachUserBeforeDelete(
  db: Database,
  userId: string,
  targetIds: string[],
  actingUserId: string,
) {
  const now = new Date();

  const ownedLeads = await db
    .select({ id: leads.id })
    .from(leads)
    .where(eq(leads.assignedTo, userId));
  const { applyEpisodeChange, lockLead, lockUnresolvedException, readAuthoritativeClock } =
    await import("./followUpExceptionService.js");
  for (const leadId of ownedLeads.map((row) => row.id).sort()) {
    await db.transaction(async (tx) => {
      const locked = await lockLead(tx, leadId);
      if (!locked?.assignedTo) return;
      await lockUnresolvedException(tx, leadId);
      const at = await readAuthoritativeClock(tx);
      await applyEpisodeChange(tx, locked, {
        nextAssignedTo: null,
        mode: "release",
        actor: "system",
        userId: null,
        at,
      });
    });
  }

  const taskRows = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(eq(tasks.assignedTo, userId));
  if (targetIds.length === 0) {
    await db
      .update(tasks)
      .set({ assignedTo: null, updatedAt: now })
      .where(eq(tasks.assignedTo, userId));
  } else {
    await moveOwnedRows(
      taskRows.map((row) => row.id),
      targetIds,
      async (targetId, bucket) => {
        await db
          .update(tasks)
          .set({ assignedTo: targetId, updatedAt: now })
          .where(inArray(tasks.id, bucket));
      },
    );
  }

  const projectRows = await db
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.assignedTo, userId));
  if (targetIds.length === 0) {
    await db
      .update(projects)
      .set({ assignedTo: null, updatedAt: now })
      .where(eq(projects.assignedTo, userId));
  } else {
    await moveOwnedRows(
      projectRows.map((row) => row.id),
      targetIds,
      async (targetId, bucket) => {
        await db
          .update(projects)
          .set({ assignedTo: targetId, updatedAt: now })
          .where(inArray(projects.id, bucket));
      },
    );
  }

  const visitTargets = targetIds.length > 0 ? targetIds : [actingUserId];
  const visitRows = await db
    .select({ id: siteVisits.id })
    .from(siteVisits)
    .where(eq(siteVisits.agentId, userId));
  await moveOwnedRows(
    visitRows.map((row) => row.id),
    visitTargets,
    async (targetId, bucket) => {
      await db
        .update(siteVisits)
        .set({ agentId: targetId, updatedAt: now })
        .where(inArray(siteVisits.id, bucket));
    },
  );

  const campaignRows = await db
    .select({ id: whatsappCampaigns.id })
    .from(whatsappCampaigns)
    .where(eq(whatsappCampaigns.assignedAgentId, userId));
  if (targetIds.length === 0) {
    await db
      .update(whatsappCampaigns)
      .set({ assignedAgentId: null, updatedAt: now })
      .where(eq(whatsappCampaigns.assignedAgentId, userId));
  } else {
    await moveOwnedRows(
      campaignRows.map((row) => row.id),
      targetIds,
      async (targetId, bucket) => {
        await db
          .update(whatsappCampaigns)
          .set({ assignedAgentId: targetId, updatedAt: now })
          .where(inArray(whatsappCampaigns.id, bucket));
      },
    );
  }

  const whatsappLeadRows = await db
    .select({ id: whatsappLeads.id })
    .from(whatsappLeads)
    .where(eq(whatsappLeads.assignedAgentId, userId));
  if (targetIds.length === 0) {
    await db
      .update(whatsappLeads)
      .set({ assignedAgentId: null, updatedAt: now })
      .where(eq(whatsappLeads.assignedAgentId, userId));
  } else {
    await moveOwnedRows(
      whatsappLeadRows.map((row) => row.id),
      targetIds,
      async (targetId, bucket) => {
        await db
          .update(whatsappLeads)
          .set({ assignedAgentId: targetId, updatedAt: now })
          .where(inArray(whatsappLeads.id, bucket));
      },
    );
  }

  await db
    .update(leadAssignmentRules)
    .set({
      assigneeIds: sql`array_remove(${leadAssignmentRules.assigneeIds}, ${userId}::text)`,
      updatedAt: now,
    })
    .where(sql`${userId}::text = ANY(${leadAssignmentRules.assigneeIds})`);

  await db
    .update(facebookForms)
    .set({
      assigneeIds: sql`array_remove(${facebookForms.assigneeIds}, ${userId}::text)`,
      updatedAt: now,
    })
    .where(sql`${userId}::text = ANY(${facebookForms.assigneeIds})`);

  await db
    .update(users)
    .set({ reportingToId: null })
    .where(and(eq(users.orgId, SINGLE_TENANT_ORG_ID), eq(users.reportingToId, userId)));
  await db
    .update(users)
    .set({ generalManagerId: null })
    .where(and(eq(users.orgId, SINGLE_TENANT_ORG_ID), eq(users.generalManagerId, userId)));

  await db
    .update(auditLogs)
    .set({
      entityName: null,
      metadata: sql`${auditLogs.metadata} - 'email' - 'name' - 'userName'`,
    })
    .where(and(eq(auditLogs.entityType, "user"), eq(auditLogs.entityId, userId)));

  await releaseBlockingUserReferences(db, userId, actingUserId);
}

function buildUserSearchFilters(search?: string) {
  const filters = [eq(users.orgId, SINGLE_TENANT_ORG_ID)];

  if (search) {
    const term = `%${search}%`;
    filters.push(
      or(
        ilike(users.name, term),
        ilike(users.email, term),
        ilike(users.username, term),
        ilike(users.firstName, term),
        ilike(users.lastName, term),
        ilike(users.workEmail, term),
      )!,
    );
  }

  return filters;
}

function applyUserStatusFilter(
  filters: ReturnType<typeof buildUserSearchFilters>,
  status: "active" | "inactive" | "all",
  legacyIsActive?: boolean,
) {
  if (status === "active") {
    filters.push(eq(users.isActive, true));
  } else if (status === "inactive") {
    filters.push(eq(users.isActive, false));
  } else if (legacyIsActive !== undefined) {
    filters.push(eq(users.isActive, legacyIsActive));
  }
}

function buildUserListFilters(
  query: Pick<ListUsersQuery, "search" | "role" | "status" | "isActive">,
  viewer?: AuthUser,
  teamIds?: string[],
) {
  const filters = buildUserSearchFilters(query.search);

  if (query.role) {
    filters.push(eq(users.role, query.role));
  }

  applyUserStatusFilter(filters, query.status ?? "all", query.isActive);

  if (viewer?.role === "manager") {
    filters.push(inArray(users.id, teamIds?.length ? teamIds : [viewer.id]));
  }

  return and(...filters);
}

const USER_EXPORT_HEADERS = [
  "Username",
  "Full Name",
  "First Name",
  "Last Name",
  "Email",
  "Work Email",
  "Role Label",
  "Role",
  "Department",
  "Designation",
  "Work Phone",
  "Status",
  "Created At",
] as const;

export function createUserService(db: Database) {
  return {
    async list(query: ListUsersQuery, viewer?: AuthUser) {
      const teamIds =
        viewer?.role === "manager"
          ? await createReportingHierarchyService(db).visibleUserIds(viewer.id, "manager")
          : undefined;
      const whereClause = buildUserListFilters(query, viewer, teamIds);
      const offset = (query.page - 1) * query.pageSize;
      const activeAdminCount = await countActiveAdmins(db);

      const rows = await db
        .select()
        .from(users)
        .where(whereClause)
        .orderBy(desc(users.createdAt))
        .limit(query.pageSize)
        .offset(offset);

      const [{ count }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(whereClause);

      return {
        items: rows.map((row) => toPublicUser(row, activeAdminCount)),
        page: query.page,
        pageSize: query.pageSize,
        total: Number(count),
      };
    },

    async exportCsv(query: UserExportQuery, viewer?: AuthUser) {
      const teamIds =
        viewer?.role === "manager"
          ? await createReportingHierarchyService(db).visibleUserIds(viewer.id, "manager")
          : undefined;
      const whereClause = buildUserListFilters(query, viewer, teamIds);

      const rows = await db
        .select()
        .from(users)
        .where(whereClause)
        .orderBy(desc(users.createdAt))
        .limit(10_000);

      return toCsv(
        [...USER_EXPORT_HEADERS],
        rows.map((row) => [
          row.username,
          row.name,
          row.firstName,
          row.lastName,
          row.email,
          row.workEmail,
          row.roleLabel ?? defaultRoleLabel(row.role),
          row.role,
          row.department,
          row.designation,
          row.workPhone ?? row.phone,
          row.isActive ? "Active" : "Inactive",
          row.createdAt.toISOString(),
        ]),
      );
    },

    async getScopeCounts(query: UserScopeCountsQuery, viewer?: AuthUser) {
      const teamIds =
        viewer?.role === "manager"
          ? await createReportingHierarchyService(db).visibleUserIds(viewer.id, "manager")
          : undefined;
      const shared = buildUserSearchFilters(query.search);
      if (viewer?.role === "manager") {
        shared.push(inArray(users.id, teamIds?.length ? teamIds : [viewer.id]));
      }

      const [allRow, activeRow, inactiveRow] = await Promise.all([
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(users)
          .where(and(...shared)),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(users)
          .where(and(...shared, eq(users.isActive, true))),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(users)
          .where(and(...shared, eq(users.isActive, false))),
      ]);

      return {
        all: Number(allRow[0]?.count ?? 0),
        active: Number(activeRow[0]?.count ?? 0),
        inactive: Number(inactiveRow[0]?.count ?? 0),
      };
    },

    async getById(id: string) {
      const [row] = await db
        .select()
        .from(users)
        .where(and(eq(users.id, id), eq(users.orgId, SINGLE_TENANT_ORG_ID)))
        .limit(1);

      if (!row) {
        throw notFound("User not found");
      }

      const activeAdminCount = await countActiveAdmins(db);
      return toPublicUser(row, activeAdminCount);
    },

    async listRoles() {
      return db.select().from(userRoles).orderBy(asc(userRoles.name));
    },

    async create(payload: CreateUserInput) {
      const email = payload.email.toLowerCase();
      let username = payload.username.toLowerCase();

      const passwordPolicy = validatePasswordPolicy(payload.password);
      if (!passwordPolicy.valid) {
        throw conflict(passwordPolicy.errors[0] ?? "Invalid password", "VALIDATION_ERROR");
      }

      const [existingEmail] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      if (existingEmail) {
        throw conflict("Email already in use", "EMAIL_IN_USE");
      }

      for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = attempt === 0 ? username : `${username}${attempt}`;
        const [existingUsername] = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.username, candidate))
          .limit(1);

        if (!existingUsername) {
          username = candidate;
          break;
        }

        if (attempt === 4) {
          username = `${deriveUsernameFromEmail(email)}.${Date.now().toString(36)}`.slice(0, 50);
        }
      }

      const hierarchy = createReportingHierarchyService(db);
      let reportingToId = payload.reportingToId ?? null;
      if (payload.role === "manager" && !reportingToId) {
        const admins = await db
          .select({ id: users.id })
          .from(users)
          .where(
            and(
              eq(users.orgId, SINGLE_TENANT_ORG_ID),
              eq(users.role, "admin"),
              eq(users.isActive, true),
            ),
          );
        if (admins.length === 1) reportingToId = admins[0]!.id;
      }
      if (reportingToId) {
        await hierarchy.assertNewAssignment(payload.role, reportingToId);
      }

      const passwordHash = await hashPassword(payload.password);
      const name = resolveDisplayName({
        name: payload.name,
        firstName: payload.firstName,
        lastName: payload.lastName,
        username,
      });

      const [row] = await db
        .insert(users)
        .values({
          orgId: SINGLE_TENANT_ORG_ID,
          username,
          email,
          name,
          firstName: trimOptional(payload.firstName) ?? null,
          lastName: trimOptional(payload.lastName) ?? null,
          workEmail: trimOptional(payload.workEmail) ?? email,
          workPhone: trimOptional(payload.workPhone) ?? trimOptional(payload.phone) ?? null,
          personalPhone: trimOptional(payload.personalPhone) ?? null,
          homeLocation: trimOptional(payload.homeLocation) ?? null,
          department: trimOptional(payload.department) ?? null,
          designation: trimOptional(payload.designation) ?? null,
          timeZone: trimOptional(payload.timeZone) ?? null,
          brokerNumber: trimOptional(payload.brokerNumber) ?? null,
          description: trimOptional(payload.description) ?? null,
          roleLabel: trimOptional(payload.roleLabel) ?? defaultRoleLabel(payload.role),
          generalManagerId: payload.generalManagerId ?? null,
          reportingToId,
          role: payload.role,
          phone: trimOptional(payload.phone) ?? trimOptional(payload.workPhone) ?? null,
          passwordHash,
          isActive: payload.isActive ?? true,
          isFirstLogin: true,
        })
        .returning();

      if (payload.role === "manager" && (payload.isActive ?? true)) {
        await hierarchy.pinLegacyManagerIfNeeded();
      }

      return toPublicUser(row!);
    },

    async update(id: string, payload: UpdateUserInput, actingUserId?: string) {
      const [existing] = await db
        .select()
        .from(users)
        .where(and(eq(users.id, id), eq(users.orgId, SINGLE_TENANT_ORG_ID)))
        .limit(1);

      if (!existing) {
        throw notFound("User not found");
      }

      await assertCanRemoveAdminPrivileges(db, existing, payload);

      if (actingUserId && actingUserId === id) {
        if (payload.isActive === false && !isRemovingAdminPrivileges(existing, payload)) {
          throw forbidden("You cannot deactivate your own account");
        }
        if (
          payload.role !== undefined &&
          payload.role !== existing.role &&
          !isRemovingAdminPrivileges(existing, payload)
        ) {
          throw forbidden("You cannot change your own role");
        }
      }

      if (payload.email) {
        const email = payload.email.toLowerCase();
        const [duplicate] = await db
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.email, email), ne(users.id, id)))
          .limit(1);

        if (duplicate) {
          throw conflict("A user with this email already exists", "EMAIL_IN_USE");
        }
      }

      const hierarchy = createReportingHierarchyService(db);
      if (payload.reportingToId !== undefined) {
        await hierarchy.assertAssignment(id, payload.reportingToId);
      }
      if (payload.generalManagerId) {
        await hierarchy.assertAssignment(id, payload.generalManagerId);
      }
      const nextReporting = payload.reportingToId ?? existing.reportingToId;
      const nextGeneral = payload.generalManagerId ?? existing.generalManagerId;
      if (nextReporting && nextGeneral && nextReporting !== nextGeneral) {
        throw badRequest("An employee has one primary manager");
      }
      if (payload.isActive === false && existing.isActive && existing.role === "manager") {
        await hierarchy.releaseManagerReports({
          managerId: id,
          actorId: actingUserId ?? id,
          disposition: payload.reportingDisposition,
          reassignToId: payload.reassignReportsToId,
        });
      }

      if (payload.username) {
        const username = payload.username.toLowerCase();
        const [duplicate] = await db
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.username, username), ne(users.id, id)))
          .limit(1);

        if (duplicate) {
          throw conflict("This username is already taken", "USERNAME_IN_USE");
        }
      }

      const update: Partial<typeof users.$inferInsert> = {};

      if (payload.username !== undefined) update.username = payload.username.toLowerCase();
      if (payload.name !== undefined) update.name = payload.name.trim();
      if (payload.email !== undefined) update.email = payload.email.toLowerCase();
      if (payload.phone !== undefined) update.phone = trimOptional(payload.phone);
      if (payload.role !== undefined) update.role = payload.role;
      if (payload.isActive !== undefined) update.isActive = payload.isActive;
      if (payload.firstName !== undefined) update.firstName = trimOptional(payload.firstName);
      if (payload.lastName !== undefined) update.lastName = trimOptional(payload.lastName);
      if (payload.workEmail !== undefined) update.workEmail = trimOptional(payload.workEmail);
      if (payload.workPhone !== undefined) update.workPhone = trimOptional(payload.workPhone);
      if (payload.personalPhone !== undefined) {
        update.personalPhone = trimOptional(payload.personalPhone);
      }
      if (payload.homeLocation !== undefined)
        update.homeLocation = trimOptional(payload.homeLocation);
      if (payload.department !== undefined) update.department = trimOptional(payload.department);
      if (payload.designation !== undefined) update.designation = trimOptional(payload.designation);
      if (payload.timeZone !== undefined) update.timeZone = trimOptional(payload.timeZone);
      if (payload.brokerNumber !== undefined)
        update.brokerNumber = trimOptional(payload.brokerNumber);
      if (payload.description !== undefined) update.description = trimOptional(payload.description);
      if (payload.roleLabel !== undefined) update.roleLabel = trimOptional(payload.roleLabel);
      if (payload.generalManagerId !== undefined) {
        update.generalManagerId = payload.generalManagerId;
      }
      if (payload.reportingToId !== undefined) update.reportingToId = payload.reportingToId;

      // Routes normalize roleLabel -> role; keep labels in sync when only role is sent.
      if (payload.role !== undefined && payload.roleLabel === undefined) {
        update.roleLabel = defaultRoleLabel(payload.role);
      }

      if (
        payload.firstName !== undefined ||
        payload.lastName !== undefined ||
        payload.username !== undefined
      ) {
        update.name = resolveDisplayName({
          name: payload.name ?? existing.name,
          firstName: payload.firstName ?? existing.firstName ?? undefined,
          lastName: payload.lastName ?? existing.lastName ?? undefined,
          username: payload.username ?? existing.username,
        });
      }

      await db.update(users).set(update).where(eq(users.id, id));

      if (payload.isActive === false && existing.isActive) {
        await revokeAllUserSessions(id);
      }

      if (
        (payload.role === "manager" || existing.role === "manager") &&
        (payload.isActive ?? existing.isActive)
      ) {
        await hierarchy.pinLegacyManagerIfNeeded();
      }

      return this.getById(id);
    },

    async resetPassword(id: string, payload: ResetUserPasswordInput) {
      const [existing] = await db
        .select()
        .from(users)
        .where(and(eq(users.id, id), eq(users.orgId, SINGLE_TENANT_ORG_ID)))
        .limit(1);

      if (!existing) {
        throw notFound("User not found");
      }

      const result = await setUserPassword(db, id, payload.newPassword, existing.passwordHash);
      if (!result.valid) {
        throw conflict(result.errors[0] ?? "Invalid password", "VALIDATION_ERROR");
      }

      await revokeAllUserSessions(id);

      return this.getById(id);
    },

    /**
     * Reassign open leads, then delete the user row so their name cannot appear
     * on leads, history, or assignee lists.
     */
    async deleteWithLeadReassignment(id: string, payload: DeleteUserInput, actingUserId: string) {
      const [existing] = await db
        .select()
        .from(users)
        .where(and(eq(users.id, id), eq(users.orgId, SINGLE_TENANT_ORG_ID)))
        .limit(1);

      if (!existing) {
        throw notFound("User not found");
      }

      if (actingUserId === id) {
        throw forbidden("You cannot delete your own account");
      }

      await assertCanRemoveAdminPrivileges(db, existing, { isActive: false });

      const assignedLeads = await db
        .select({ id: leads.id })
        .from(leads)
        .where(
          and(
            eq(leads.orgId, SINGLE_TENANT_ORG_ID),
            eq(leads.assignedTo, id),
            isNull(leads.deletedAt),
          ),
        );

      const leadIds = assignedLeads.map((row) => row.id);
      const reassignToUserIds = payload.reassignToUserIds.filter((userId) => userId !== id);

      if (leadIds.length > 0 && reassignToUserIds.length === 0) {
        throw badRequest(
          `This user has ${leadIds.length} assigned lead${leadIds.length === 1 ? "" : "s"}. Select at least one agent to receive them.`,
          { leadCount: leadIds.length },
          "LEADS_REQUIRE_REASSIGNMENT",
        );
      }

      let assignmentCounts: Record<string, number> = {};

      if (leadIds.length > 0) {
        const activeAssignees = await db
          .select({ id: users.id })
          .from(users)
          .where(
            and(
              eq(users.orgId, SINGLE_TENANT_ORG_ID),
              eq(users.isActive, true),
              inArray(users.id, reassignToUserIds),
            ),
          );

        if (activeAssignees.length !== reassignToUserIds.length) {
          throw badRequest(
            "One or more selected agents are missing or inactive",
            undefined,
            "INVALID_REASSIGN_TARGETS",
          );
        }

        const result = await leadService.bulkAssignLeads({
          leadIds,
          userIds: reassignToUserIds,
          actingUserId,
          assignWithHistory: true,
          applyNewStatus: false,
        });

        if (result.failed.length > 0) {
          throw conflict(
            `Could not reassign ${result.failed.length} lead${result.failed.length === 1 ? "" : "s"}. User was not deleted.`,
            "LEAD_REASSIGN_FAILED",
          );
        }

        assignmentCounts = result.assignmentCounts;
      }

      await detachUserBeforeDelete(db, id, reassignToUserIds, actingUserId);
      await db
        .update(users)
        .set({ isActive: false })
        .where(and(eq(users.id, id), eq(users.orgId, SINGLE_TENANT_ORG_ID)));
      await revokeAllUserSessions(id);

      try {
        await db.delete(users).where(and(eq(users.id, id), eq(users.orgId, SINGLE_TENANT_ORG_ID)));
      } catch (err) {
        if (isForeignKeyError(err)) {
          const table = postgresField(err, "table");
          throw conflict(
            table
              ? `Could not remove this user because ${table} still references them.`
              : "Could not remove this user because other records still reference them.",
            "USER_DELETE_BLOCKED",
          );
        }
        throw err;
      }

      return {
        user: toPublicUser(existing),
        reassignedLeadCount: leadIds.length,
        assignmentCounts,
      };
    },
  };
}

export type UserService = ReturnType<typeof createUserService>;
