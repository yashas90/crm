import { relations, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { salesBookings } from "./salesBookings.js";

export { salesBookings };

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  settings: jsonb("settings").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const userRoles = pgTable("user_roles", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  permissions: jsonb("permissions").$type<string[]>().notNull().default([]),
});

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    username: text("username").notNull().unique(),
    email: text("email").notNull().unique(),
    name: text("name").notNull(),
    firstName: text("first_name"),
    lastName: text("last_name"),
    workEmail: text("work_email"),
    workPhone: text("work_phone"),
    personalPhone: text("personal_phone"),
    homeLocation: text("home_location"),
    department: text("department"),
    designation: text("designation"),
    timeZone: text("time_zone"),
    brokerNumber: text("broker_number"),
    description: text("description"),
    roleLabel: text("role_label"),
    generalManagerId: uuid("general_manager_id").references((): AnyPgColumn => users.id),
    reportingToId: uuid("reporting_to_id").references((): AnyPgColumn => users.id),
    role: text("role").notNull(),
    phone: text("phone"),
    passwordHash: text("password_hash"),
    isActive: boolean("is_active").notNull().default(true),
    isFirstLogin: boolean("is_first_login").notNull().default(true),
    sessionsRevokedAt: timestamp("sessions_revoked_at", { withTimezone: true }),
    reportEmailEnabled: boolean("report_email_enabled").notNull().default(true),
    trackingPolicyEnabled: boolean("tracking_policy_enabled").notNull().default(true),
    /** Default false: leaderboard shows initials until the user opts in. */
    showLeaderboardAvatar: boolean("show_leaderboard_avatar").notNull().default(false),
    expoPushToken: text("expo_push_token"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("users_role_check", sql`${table.role} in ('admin', 'manager', 'agent')`),
    index("users_username_idx").on(table.username),
    index("users_org_id_idx").on(table.orgId),
    index("users_general_manager_id_idx").on(table.generalManagerId),
    index("users_reporting_to_id_idx").on(table.reportingToId),
  ],
);

export const leads = pgTable(
  "leads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    /** Human-readable ID shown in UI — PROP-0001, auto-incrementing per org. */
    leadCode: text("lead_code").notNull(),
    assignedTo: uuid("assigned_to").references(() => users.id),
    /** Operational assignment identity. Null until the maintaining transaction, and null when unassigned. */
    assignmentEpisodeId: uuid("assignment_episode_id"),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    email: text("email"),
    phone: text("phone"),
    secondaryPhone: text("secondary_phone"),
    city: text("city"),
    state: text("state"),
    subStatus: text("sub_status"),
    locality: text("locality"),
    country: text("country"),
    zone: text("zone"),
    propertyType: text("property_type"),
    propertySubType: text("property_sub_type"),
    bhk: text("bhk"),
    bhkType: text("bhk_type"),
    propertyStatus: text("property_status"),
    minBudget: numeric("min_budget", { precision: 14, scale: 2 }),
    maxBudget: numeric("max_budget", { precision: 14, scale: 2 }),
    carpetAreaSqft: numeric("carpet_area_sqft", { precision: 12, scale: 2 }),
    builtUpAreaSqft: numeric("built_up_area_sqft", { precision: 12, scale: 2 }),
    latitude: numeric("latitude", { precision: 10, scale: 7 }),
    longitude: numeric("longitude", { precision: 10, scale: 7 }),
    leadSource: text("lead_source"),
    projectName: text("project_name"),
    estimatedValue: numeric("estimated_value", { precision: 14, scale: 2 }),
    leadStatus: text("lead_status").notNull().default("new"),
    temperature: text("temperature"),
    notes: text("notes"),
    tags: text("tags").array(),
    customFields: jsonb("custom_fields").$type<Record<string, unknown>>(),
    lastContactedAt: timestamp("last_contacted_at", { withTimezone: true }),
    nextFollowupAt: timestamp("next_followup_at", { withTimezone: true }),
    followUpCount: integer("follow_up_count").notNull().default(0),
    coldSince: timestamp("cold_since", { withTimezone: true }),
    score: integer("score").notNull().default(0),
    scoreUpdatedAt: timestamp("score_updated_at", { withTimezone: true }),
    whatsappRepliedAt: timestamp("whatsapp_replied_at", { withTimezone: true }),
    closeReason: text("close_reason"),
    closeReasonNote: text("close_reason_note"),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }),
    /** When the lead entered NA (not_interested / dropped). Used for 45-day hard-delete. */
    naSinceAt: timestamp("na_since_at", { withTimezone: true }),
    slaBreachedAt: timestamp("sla_breached_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    projectId: uuid("project_id").references(() => projects.id),
    /** Pool contact this lead was qualified from. Null for every other source. */
    sourceContactPoolId: uuid("source_contact_pool_id"),
    /** Agent who qualified the calling-data contact into this lead. */
    sourceAgentId: uuid("source_agent_id").references(() => users.id, { onDelete: "set null" }),
    qualifiedAt: timestamp("qualified_at", { withTimezone: true }),
    /** Spec pipeline: new, contacted, site_visit_scheduled, site_visit_done, negotiation, closed_won, closed_lost. */
    pipelineStage: text("pipeline_stage"),
    /** Last 10 digits of phone. Null when the number is too short to dedupe. */
    phoneKey: text("phone_key"),
    /** Oldest lead for this phone in the same active/deleted bucket. List queries filter on this instead of a window sort. */
    isPrimaryPhone: boolean("is_primary_phone").notNull().default(true),
  },
  (table) => [
    check(
      "leads_lead_status_check",
      sql`${table.leadStatus} in ('new', 'contacted', 'qualified', 'negotiation', 'won', 'lost', 'not_interested', 'dropped')`,
    ),
    check("leads_temperature_check", sql`${table.temperature} in ('cold', 'warm', 'hot')`),
    index("leads_org_id_idx").on(table.orgId),
    index("leads_org_id_assigned_to_idx").on(table.orgId, table.assignedTo),
    index("leads_org_id_lead_status_idx").on(table.orgId, table.leadStatus),
    index("leads_org_id_phone_idx").on(table.orgId, table.phone),
    index("leads_project_id_idx").on(table.projectId),
    uniqueIndex("leads_org_lead_code_uidx").on(table.orgId, table.leadCode),
    index("leads_lead_code_idx").on(table.leadCode),
    index("leads_source_contact_pool_id_idx").on(table.sourceContactPoolId),
    index("leads_pipeline_stage_idx").on(table.pipelineStage),
    index("leads_phone_key_active_idx")
      .on(table.phoneKey, table.createdAt, table.id)
      .where(sql`${table.phoneKey} is not null and ${table.deletedAt} is null`),
    index("leads_primary_active_created_idx")
      .on(table.createdAt)
      .where(sql`${table.deletedAt} is null and ${table.isPrimaryPhone}`),
  ],
);

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    name: text("name").notNull(),
    status: text("status").notNull().default("new"),
    projectType: text("project_type").notNull(),
    subType: text("sub_type"),
    availability: boolean("availability").notNull().default(true),
    facing: text("facing").array(),
    landArea: text("land_area"),
    certificate: text("certificate"),
    description: text("description"),
    notes: text("notes"),
    builderName: text("builder_name"),
    builderPhone: text("builder_phone"),
    builderContactName: text("builder_contact_name"),
    builderContactPhone: text("builder_contact_phone"),
    reraNumbers: text("rera_numbers").array(),
    minPrice: numeric("min_price", { precision: 14, scale: 2 }),
    maxPrice: numeric("max_price", { precision: 14, scale: 2 }),
    brokeragePercent: numeric("brokerage_percent", { precision: 5, scale: 2 }),
    startDate: date("start_date"),
    endDate: date("end_date"),
    possessionDate: date("possession_date"),
    assignedTo: uuid("assigned_to").references(() => users.id),
    projectCategory: text("project_category").notNull().default("residential"),
    unitsInfo: jsonb("units_info").$type<{
      units: Array<{
        type: string;
        count: number;
        carpetArea?: string;
        minPrice?: number;
        maxPrice?: number;
      }>;
    }>(),
    blocksInfo: jsonb("blocks_info").$type<{
      numberOfBlocks?: number;
      floorsPerBlock?: number;
      unitsPerFloor?: number;
      notes?: string;
    }>(),
    amenities: text("amenities").array(),
    gallery: jsonb("gallery").$type<{
      items: Array<{
        id: string;
        name: string;
        url?: string;
        fileKey?: string;
        mimeType?: string;
        placeholder?: boolean;
      }>;
    }>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    check(
      "projects_status_check",
      sql`${table.status} in ('new', 'pre_launch', 'launch', 'ongoing', 'completed')`,
    ),
    check(
      "projects_project_type_check",
      sql`${table.projectType} in ('residential', 'commercial', 'agricultural', 'plot', 'mixed')`,
    ),
    check(
      "projects_project_category_check",
      sql`${table.projectCategory} in ('residential', 'commercial', 'agricultural')`,
    ),
    index("projects_name_idx").on(table.name),
    index("projects_status_idx").on(table.status),
    index("projects_project_category_idx").on(table.projectCategory),
    index("projects_assigned_to_idx").on(table.assignedTo),
    index("projects_org_id_idx").on(table.orgId),
  ],
);

export const escalationSchedules = pgTable(
  "escalation_schedules",
  {
    orgId: uuid("org_id")
      .primaryKey()
      .references(() => organizations.id),
    enabled: boolean("enabled").notNull().default(false),
    timezone: text("timezone").notNull(),
    workingDays: smallint("working_days").array().notNull(),
    opensAt: time("opens_at").notNull(),
    closesAt: time("closes_at").notNull(),
    deadlineWorkingMinutes: integer("deadline_working_minutes").notNull(),
    activatedAt: timestamp("activated_at", { withTimezone: true, mode: "date" }),
    disabledAt: timestamp("disabled_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "escalation_schedules_days_check",
      sql`((escalation_working_days_valid(${table.workingDays})) IS TRUE)`,
    ),
    check(
      "escalation_schedules_window_check",
      sql`((${table.opensAt} < ${table.closesAt}) IS TRUE)`,
    ),
    check(
      "escalation_schedules_deadline_check",
      sql`((${table.deadlineWorkingMinutes} = 30) IS TRUE)`,
    ),
    check(
      "escalation_schedules_activation_check",
      sql`((
        (${table.enabled} = false AND ${table.activatedAt} IS NULL AND ${table.disabledAt} IS NULL)
        OR (${table.enabled} = true AND ${table.activatedAt} IS NOT NULL)
        OR (${table.enabled} = false AND ${table.activatedAt} IS NOT NULL AND ${table.disabledAt} IS NOT NULL)
      ) IS TRUE)`,
    ),
  ],
);

export const callAttemptSessions = pgTable(
  "call_attempt_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id),
    actorUserId: uuid("actor_user_id").notNull(),
    assignmentEpisodeId: uuid("assignment_episode_id").notNull(),
    agentDeviceId: uuid("agent_device_id").notNull(),
    installationId: text("installation_id").notNull(),
    destinationE164: text("destination_e164").notNull(),
    destinationDigits: text("destination_digits").notNull(),
    state: text("state").notNull(),
    operationalLinkCommitted: boolean("operational_link_committed").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
    evidenceAcceptUntil: timestamp("evidence_accept_until", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    check(
      "call_attempt_sessions_state_check",
      sql`((${table.state} IN ('authorized', 'superseded', 'expired', 'consumed')) IS TRUE)`,
    ),
    check(
      "call_attempt_sessions_window_check",
      sql`((
        ${table.expiresAt} = ${table.createdAt} + interval '15 minutes'
        AND ${table.evidenceAcceptUntil} = ${table.createdAt} + interval '7 days'
        AND (${table.consumedAt} IS NULL OR ${table.consumedAt} >= ${table.createdAt})
      ) IS TRUE)`,
    ),
    check(
      "call_attempt_sessions_device_state_check",
      sql`((
        char_length(${table.installationId}) > 0
        AND (
          (${table.state} = 'authorized' AND ${table.consumedAt} IS NULL)
          OR (${table.state} = 'consumed' AND ${table.consumedAt} IS NOT NULL)
          OR (${table.state} IN ('superseded', 'expired') AND ${table.consumedAt} IS NULL)
        )
      ) IS TRUE)`,
    ),
    uniqueIndex("call_attempt_sessions_one_authorized_uidx")
      .on(table.leadId)
      .where(sql`${table.state} = 'authorized'`),
    index("call_attempt_sessions_device_idx").on(table.agentDeviceId, table.createdAt),
  ],
);

export const deviceCallEvidence = pgTable(
  "device_call_evidence",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => callAttemptSessions.id),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id),
    actorUserId: uuid("actor_user_id").notNull(),
    assignmentEpisodeId: uuid("assignment_episode_id").notNull(),
    agentDeviceId: uuid("agent_device_id").notNull(),
    callLogId: text("call_log_id").notNull(),
    direction: text("direction").notNull(),
    durationSeconds: integer("duration_seconds").notNull(),
    deviceObservedAt: timestamp("device_observed_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    normalizedCallStart: timestamp("normalized_call_start", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    observedDestinationDigits: text("observed_destination_digits").notNull(),
    contactReceiptAt: timestamp("contact_receipt_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    eligible: boolean("eligible").notNull(),
    ineligibilityReason: text("ineligibility_reason"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "device_call_evidence_duration_check",
      sql`((${table.durationSeconds} >= 0 AND ${table.durationSeconds} <= 14400) IS TRUE)`,
    ),
    check("device_call_evidence_direction_check", sql`((${table.direction} = 'outgoing') IS TRUE)`),
    check(
      "device_call_evidence_eligible_check",
      sql`((
        (${table.eligible} = true AND ${table.direction} = 'outgoing' AND ${table.durationSeconds} > 0 AND ${table.ineligibilityReason} IS NULL)
        OR (
          ${table.eligible} = false AND ${table.direction} = 'outgoing' AND ${table.ineligibilityReason} IS NOT NULL AND (
            (${table.ineligibilityReason} = 'zero_duration' AND ${table.durationSeconds} = 0)
            OR (${table.ineligibilityReason} = 'technical_failure' AND ${table.durationSeconds} >= 0)
            OR (${table.ineligibilityReason} = 'previous_episode' AND ${table.durationSeconds} >= 0)
          )
        )
      ) IS TRUE)`,
    ),
    uniqueIndex("device_call_evidence_replay_uidx").on(table.agentDeviceId, table.callLogId),
    index("device_call_evidence_session_idx").on(table.sessionId, table.createdAt),
  ],
);

export const callRecords = pgTable(
  "call_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    leadId: uuid("lead_id").references(() => leads.id),
    phoneNumber: text("phone_number").notNull(),
    direction: text("direction").notNull(),
    status: text("status").notNull(),
    source: text("source").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    durationSeconds: integer("duration_seconds").notNull(),
    disposition: text("disposition"),
    outcome: text("outcome"),
    notes: text("notes"),
    callAttemptSessionId: uuid("call_attempt_session_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.callAttemptSessionId],
      foreignColumns: [callAttemptSessions.id],
      name: "call_records_session_fk",
    }),
    uniqueIndex("call_records_session_uidx")
      .on(table.callAttemptSessionId)
      .where(sql`${table.callAttemptSessionId} is not null`),
    check("call_records_direction_check", sql`${table.direction} in ('incoming', 'outgoing')`),
    check(
      "call_records_status_check",
      sql`${table.status} in ('completed', 'missed', 'rejected', 'failed')`,
    ),
    check(
      "call_records_source_check",
      sql`${table.source} in ('mobile-manual', 'mobile-auto', 'web-manual', 'mobile-dialpad')`,
    ),
    index("call_records_org_user_started_at_idx").on(table.orgId, table.userId, table.startedAt),
    index("call_records_org_lead_id_idx").on(table.orgId, table.leadId),
    index("call_records_phone_number_idx").on(table.phoneNumber),
  ],
);

export const leadActivities = pgTable(
  "lead_activities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    userId: uuid("user_id").references(() => users.id),
    type: text("type").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "lead_activities_type_check",
      sql`${table.type} in ('call', 'note', 'status_change', 'meeting', 'task', 'follow_up', 'assignment_change', 'site_visit')`,
    ),
    index("lead_activities_lead_id_created_at_idx").on(table.leadId, table.createdAt.desc()),
    index("lead_activities_org_id_idx").on(table.orgId),
  ],
);

export const adLeads = pgTable(
  "ad_leads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    source: text("source").notNull(),
    externalLeadId: text("external_lead_id").notNull(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id),
    rawPayload: jsonb("raw_payload").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("ad_leads_source_external_lead_id_unique").on(table.source, table.externalLeadId),
    index("ad_leads_lead_id_idx").on(table.leadId),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    type: text("type").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    isRead: boolean("is_read").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("notifications_user_id_created_at_idx").on(table.userId, table.createdAt.desc()),
    index("notifications_user_id_unread_idx").on(table.userId, table.isRead),
  ],
);

export const leadAssignmentEscalations = pgTable(
  "lead_assignment_escalations",
  {
    assignmentEpisodeId: uuid("assignment_episode_id").primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id),
    assigneeUserId: uuid("assignee_user_id").notNull(),
    scheduleVersion: integer("schedule_version").notNull(),
    scheduleSnapshot: jsonb("schedule_snapshot").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true, mode: "date" }).notNull(),
    dueAt: timestamp("due_at", { withTimezone: true, mode: "date" }).notNull(),
    escalatedAt: timestamp("escalated_at", { withTimezone: true, mode: "date" }),
    missingManagerAt: timestamp("missing_manager_at", { withTimezone: true, mode: "date" }),
    notificationId: uuid("notification_id").references(() => notifications.id, {
      onDelete: "set null",
    }),
    notificationDeliveredAt: timestamp("notification_delivered_at", {
      withTimezone: true,
      mode: "date",
    }),
    escalationManagerId: uuid("escalation_manager_id"),
    notificationRetryAt: timestamp("notification_retry_at", { withTimezone: true, mode: "date" }),
    notificationAttemptCount: integer("notification_attempt_count").notNull().default(0),
    contactEvidenceId: uuid("contact_evidence_id").references(() => deviceCallEvidence.id),
    contactReceiptAt: timestamp("contact_receipt_at", { withTimezone: true, mode: "date" }),
    contactProcessedAt: timestamp("contact_processed_at", { withTimezone: true, mode: "date" }),
    contactClassification: text("contact_classification"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true, mode: "date" }),
    resolutionReason: text("resolution_reason"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "lead_assignment_escalations_snapshot_check",
      sql`((
        jsonb_typeof(${table.scheduleSnapshot}) = 'object'
        AND ${table.scheduleSnapshot} ? 'timezone'
        AND ${table.scheduleSnapshot} ? 'working_days'
        AND ${table.scheduleSnapshot} ? 'opens_at'
        AND ${table.scheduleSnapshot} ? 'closes_at'
        AND ${table.scheduleSnapshot} ? 'version'
        AND jsonb_typeof(${table.scheduleSnapshot} -> 'timezone') = 'string'
        AND jsonb_typeof(${table.scheduleSnapshot} -> 'working_days') = 'array'
        AND jsonb_typeof(${table.scheduleSnapshot} -> 'opens_at') = 'string'
        AND jsonb_typeof(${table.scheduleSnapshot} -> 'closes_at') = 'string'
        AND jsonb_typeof(${table.scheduleSnapshot} -> 'version') = 'number'
        AND (${table.scheduleSnapshot} ->> 'version') ~ '^[0-9]+$'
        AND (${table.scheduleSnapshot} ->> 'version')::integer = ${table.scheduleVersion}
      ) IS TRUE)`,
    ),
    check(
      "lead_assignment_escalations_due_check",
      sql`((${table.dueAt} > ${table.startedAt}) IS TRUE)`,
    ),
    check(
      "lead_assignment_escalations_attempt_check",
      sql`((${table.notificationAttemptCount} >= 0) IS TRUE)`,
    ),
    check(
      "lead_assignment_escalations_escalated_after_due_check",
      sql`((${table.escalatedAt} IS NULL OR ${table.escalatedAt} >= ${table.dueAt}) IS TRUE)`,
    ),
    check(
      "lead_assignment_escalations_retry_after_missing_manager_check",
      sql`((
        ${table.notificationRetryAt} IS NULL
        OR (${table.missingManagerAt} IS NOT NULL AND ${table.notificationRetryAt} >= ${table.missingManagerAt})
      ) IS TRUE)`,
    ),
    check(
      "lead_assignment_escalations_contact_check",
      sql`((
        (
          ${table.resolvedAt} IS NULL AND ${table.resolutionReason} IS NULL
          AND ${table.contactEvidenceId} IS NULL AND ${table.contactReceiptAt} IS NULL
          AND ${table.contactProcessedAt} IS NULL AND ${table.contactClassification} IS NULL
        )
        OR (
          ${table.resolvedAt} IS NOT NULL AND ${table.resolvedAt} >= ${table.startedAt}
          AND ${table.resolutionReason} IN ('reassigned', 'unassigned', 'archived')
          AND ${table.contactEvidenceId} IS NULL AND ${table.contactReceiptAt} IS NULL
          AND ${table.contactProcessedAt} IS NULL AND ${table.contactClassification} IS NULL
        )
        OR (
          ${table.resolutionReason} = 'contact_attempt'
          AND ${table.contactClassification} IS NOT NULL
          AND ${table.contactEvidenceId} IS NOT NULL
          AND ${table.contactReceiptAt} IS NOT NULL
          AND ${table.contactProcessedAt} IS NOT NULL
          AND ${table.contactProcessedAt} >= ${table.contactReceiptAt}
          AND ${table.resolvedAt} IS NOT NULL
          AND ${table.resolvedAt} >= ${table.contactReceiptAt}
          AND (
            (${table.contactClassification} = 'timely' AND ${table.contactReceiptAt} < ${table.dueAt} AND ${table.escalatedAt} IS NULL)
            OR (${table.contactClassification} = 'late' AND ${table.contactReceiptAt} >= ${table.dueAt})
          )
        )
      ) IS TRUE)`,
    ),
    check(
      "lead_assignment_escalations_evaluation_check",
      sql`((
        (
          ${table.escalatedAt} IS NULL AND ${table.missingManagerAt} IS NULL
          AND ${table.notificationDeliveredAt} IS NULL AND ${table.notificationId} IS NULL
          AND ${table.escalationManagerId} IS NULL AND ${table.notificationRetryAt} IS NULL
          AND ${table.notificationAttemptCount} = 0
        )
        OR (
          ${table.escalatedAt} IS NOT NULL AND ${table.missingManagerAt} IS NULL
          AND ${table.notificationDeliveredAt} IS NOT NULL
          AND ${table.notificationDeliveredAt} >= ${table.escalatedAt}
          AND ${table.escalationManagerId} IS NOT NULL AND ${table.notificationRetryAt} IS NULL
          AND ${table.contactClassification} IS DISTINCT FROM 'timely'
        )
        OR (
          ${table.escalatedAt} IS NOT NULL AND ${table.missingManagerAt} IS NOT NULL
          AND ${table.missingManagerAt} >= ${table.escalatedAt}
          AND ${table.resolvedAt} IS NULL
          AND ${table.notificationDeliveredAt} IS NULL AND ${table.notificationId} IS NULL
          AND ${table.escalationManagerId} IS NULL
          AND ${table.notificationRetryAt} IS NOT NULL
          AND ${table.notificationRetryAt} >= ${table.missingManagerAt}
          AND ${table.contactClassification} IS DISTINCT FROM 'timely'
        )
        OR (
          ${table.escalatedAt} IS NOT NULL AND ${table.missingManagerAt} IS NOT NULL
          AND ${table.missingManagerAt} >= ${table.escalatedAt}
          AND ${table.resolvedAt} IS NULL
          AND ${table.notificationDeliveredAt} IS NULL AND ${table.notificationId} IS NULL
          AND ${table.escalationManagerId} IS NULL AND ${table.notificationRetryAt} IS NULL
          AND ${table.contactClassification} IS DISTINCT FROM 'timely'
        )
        OR (
          ${table.escalatedAt} IS NOT NULL AND ${table.missingManagerAt} IS NOT NULL
          AND ${table.missingManagerAt} >= ${table.escalatedAt}
          AND ${table.notificationDeliveredAt} IS NOT NULL
          AND ${table.notificationDeliveredAt} >= ${table.missingManagerAt}
          AND ${table.escalationManagerId} IS NOT NULL AND ${table.notificationRetryAt} IS NULL
          AND ${table.contactClassification} IS DISTINCT FROM 'timely'
        )
        OR (
          ${table.escalatedAt} IS NOT NULL AND ${table.missingManagerAt} IS NOT NULL
          AND ${table.missingManagerAt} >= ${table.escalatedAt}
          AND ${table.resolvedAt} IS NOT NULL
          AND ${table.notificationDeliveredAt} IS NULL AND ${table.notificationId} IS NULL
          AND ${table.escalationManagerId} IS NULL AND ${table.notificationRetryAt} IS NULL
          AND ${table.contactClassification} IS DISTINCT FROM 'timely'
          AND (
            (${table.resolutionReason} = 'contact_attempt' AND ${table.contactClassification} = 'late')
            OR ${table.resolutionReason} IN ('reassigned', 'unassigned', 'archived')
          )
        )
      ) IS TRUE)`,
    ),
    index("lead_assignment_escalations_due_idx")
      .on(table.dueAt, table.assignmentEpisodeId)
      .where(sql`${table.escalatedAt} IS NULL AND (
        ${table.resolvedAt} IS NULL
        OR (${table.resolutionReason} = 'contact_attempt' AND ${table.contactClassification} = 'late')
      )`),
    index("lead_assignment_escalations_retry_idx")
      .on(table.notificationRetryAt, table.assignmentEpisodeId)
      .where(sql`${table.resolvedAt} IS NULL
        AND ${table.notificationDeliveredAt} IS NULL
        AND ${table.missingManagerAt} IS NOT NULL
        AND ${table.notificationRetryAt} IS NOT NULL`),
  ],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    entityName: text("entity_name"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    ipAddress: text("ip_address"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("audit_logs_created_at_idx").on(table.createdAt.desc()),
    index("audit_logs_user_id_idx").on(table.userId),
    index("audit_logs_entity_idx").on(table.entityType, table.entityId),
  ],
);

export const integrationSyncState = pgTable(
  "integration_sync_state",
  {
    integration: text("integration").primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    lastError: text("last_error"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("integration_sync_state_integration_org_id_idx").on(table.integration, table.orgId),
  ],
);

export const tcfConsents = pgTable(
  "tcf_consents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id),
    consentType: text("consent_type").notNull(),
    consented: boolean("consented").notNull(),
    consentedAt: timestamp("consented_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    source: text("source"),
    ipAddress: text("ip_address"),
  },
  (table) => [
    check("tcf_consents_consent_type_check", sql`${table.consentType} in ('call', 'sms', 'email')`),
    index("tcf_consents_lead_id_idx").on(table.leadId),
  ],
);

export const projectUnits = pgTable(
  "project_units",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    unitNumber: text("unit_number").notNull(),
    floor: integer("floor").notNull(),
    bedrooms: integer("bedrooms").notNull(),
    areaSqFt: numeric("area_sq_ft", { precision: 10, scale: 2 }).notNull(),
    status: text("status").notNull().default("available"),
    priceListedRs: bigint("price_listed_rs", { mode: "number" }).notNull(),
    priceFinalRs: bigint("price_final_rs", { mode: "number" }),
    assignedLeadId: uuid("assigned_lead_id").references(() => leads.id, { onDelete: "set null" }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "project_units_status_check",
      sql`${table.status} in ('available', 'reserved', 'booked', 'sold')`,
    ),
    check("project_units_bedrooms_check", sql`${table.bedrooms} in (1, 2, 3, 4)`),
    uniqueIndex("project_units_project_unit_number_idx").on(table.projectId, table.unitNumber),
    index("project_units_project_id_idx").on(table.projectId),
    index("project_units_status_idx").on(table.status),
    index("project_units_assigned_lead_id_idx").on(table.assignedLeadId),
  ],
);

export const bookingDocuments = pgTable(
  "booking_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    unitId: uuid("unit_id")
      .notNull()
      .references(() => projectUnits.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    agentId: uuid("agent_id").references(() => users.id, { onDelete: "set null" }),
    fileKey: text("file_key").notNull(),
    fileUrl: text("file_url").notNull(),
    bookingRef: text("booking_ref").notNull(),
    generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("booking_documents_unit_id_idx").on(table.unitId),
    index("booking_documents_generated_at_idx").on(table.generatedAt),
  ],
);

export const portalWebhooks = pgTable(
  "portal_webhooks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    portalName: text("portal_name").notNull(),
    webhookToken: uuid("webhook_token").notNull().defaultRandom().unique(),
    fieldMapping: jsonb("field_mapping").$type<Record<string, string>>().notNull().default({}),
    isActive: boolean("is_active").notNull().default(true),
    lastLeadReceivedAt: timestamp("last_lead_received_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "portal_webhooks_portal_name_check",
      sql`${table.portalName} in ('99acres', 'magicbricks', 'housing', 'indiamrt', 'other')`,
    ),
    index("portal_webhooks_portal_name_idx").on(table.portalName),
  ],
);

export const agentTargets = pgTable(
  "agent_targets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    month: text("month").notNull(),
    targetCalls: integer("target_calls").notNull().default(0),
    targetSiteVisits: integer("target_site_visits").notNull().default(0),
    targetBookings: integer("target_bookings").notNull().default(0),
    targetRevenue: numeric("target_revenue", { precision: 16, scale: 2 }).notNull().default("0"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("agent_targets_user_month_idx").on(table.orgId, table.userId, table.month),
    index("agent_targets_org_month_idx").on(table.orgId, table.month),
  ],
);

export const agentTargetVersions = pgTable("agent_target_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "restrict" }),
  userId: uuid("user_id").notNull(),
  scope: text("scope").notNull(),
  effectiveOn: date("effective_on").notNull(),
  supersededOn: date("superseded_on"),
  targetCalls: integer("target_calls"),
  targetSiteVisits: integer("target_site_visits"),
  targetBookings: integer("target_bookings"),
  targetRevenue: numeric("target_revenue", { precision: 16, scale: 2 }),
  dailyCallTarget: integer("daily_call_target"),
  dailyTalkMinutes: integer("daily_talk_minutes"),
  dailyFollowUpTarget: integer("daily_follow_up_target"),
  dailySiteVisitTarget: integer("daily_site_visit_target"),
  createdBy: uuid("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Background location pings from the mobile app (09:30–20:30 IST Mon–Sun). */
export const agentLocations = pgTable(
  "agent_locations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    eventId: text("event_id"),
    deviceId: text("device_id"),
    latitude: doublePrecision("latitude").notNull(),
    longitude: doublePrecision("longitude").notNull(),
    accuracy: doublePrecision("accuracy"),
    batteryLevel: integer("battery_level"),
    networkStatus: text("network_status"),
    source: text("source").default("mobile_background"),
    speed: doublePrecision("speed"),
    heading: doublePrecision("heading"),
    altitude: doublePrecision("altitude"),
    capturedAt: timestamp("captured_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_agent_locations_user_captured").on(table.userId, table.capturedAt),
    index("idx_agent_locations_captured").on(table.capturedAt),
    uniqueIndex("idx_agent_locations_user_event").on(table.userId, table.eventId),
  ],
);

/** Registered field devices for tracking permission / heartbeat status. */
export const agentDevices = pgTable(
  "agent_devices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    deviceId: text("device_id").notNull(),
    platform: text("platform").notNull(),
    appVersion: text("app_version"),
    installationId: text("installation_id"),
    manufacturer: text("manufacturer"),
    model: text("model"),
    osVersion: text("os_version"),
    locationPermissionStatus: text("location_permission_status"),
    callLogPermissionStatus: text("call_log_permission_status"),
    trackingEnabled: boolean("tracking_enabled").notNull().default(true),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastHeartbeatAt: timestamp("last_heartbeat_at", { withTimezone: true }),
    lastLocationAt: timestamp("last_location_at", { withTimezone: true }),
    lastCallLogSyncAt: timestamp("last_call_log_sync_at", { withTimezone: true }),
    lastKnownLatitude: doublePrecision("last_known_latitude"),
    lastKnownLongitude: doublePrecision("last_known_longitude"),
    lastKnownAccuracy: doublePrecision("last_known_accuracy"),
    lastKnownCapturedAt: timestamp("last_known_captured_at", { withTimezone: true }),
    lastBootAt: timestamp("last_boot_at", { withTimezone: true }),
    queuedOfflinePingCount: integer("queued_offline_ping_count").notNull().default(0),
    permissionDeniedAt: timestamp("permission_denied_at", { withTimezone: true }),
    permissionDeniedCount: integer("permission_denied_count").notNull().default(0),
    batteryOptimizationIgnored: boolean("battery_optimization_ignored"),
    deviceStatus: text("device_status").notNull().default("UNKNOWN"),
    healthStatus: text("health_status").notNull().default("UNKNOWN"),
    /** Spec enum: active | paused | stale | offline — STALE only if likely uninstalled. */
    agentStatus: text("agent_status").notNull().default("offline"),
    isCurrent: boolean("is_current").notNull().default(true),
    replacedAt: timestamp("replaced_at", { withTimezone: true }),
    batteryLevel: integer("battery_level"),
    networkStatus: text("network_status"),
    mdmEnrolled: boolean("mdm_enrolled"),
    mdmCompliant: boolean("mdm_compliant"),
    mdmAppInstalled: boolean("mdm_app_installed"),
    mdmLastCheckInAt: timestamp("mdm_last_check_in_at", { withTimezone: true }),
    mdmManagedStatus: text("mdm_managed_status"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_agent_devices_user_device").on(table.userId, table.deviceId),
    index("idx_agent_devices_user_seen").on(table.userId, table.lastSeenAt),
    index("idx_agent_devices_health").on(table.healthStatus, table.lastSeenAt),
    index("idx_agent_devices_user_current").on(table.userId, table.isCurrent),
  ],
);

/** Org-level tracking schedule / thresholds (overrides env defaults when present). */
export const trackingSettings = pgTable(
  "tracking_settings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    enabled: boolean("enabled").notNull().default(true),
    timezone: text("timezone").notNull().default("Asia/Kolkata"),
    startTime: text("start_time").notNull().default("09:30"),
    endTime: text("end_time").notNull().default("20:30"),
    intervalMinutes: integer("interval_minutes").notNull().default(30),
    retentionDays: integer("retention_days").notNull().default(14),
    missingAlertMinutes: integer("missing_alert_minutes").notNull().default(45),
    heartbeatThresholdMinutes: integer("heartbeat_threshold_minutes").notNull().default(60),
    possibleUninstallMinutes: integer("possible_uninstall_minutes").notNull().default(1440),
    activeDays: integer("active_days").array().notNull().default([0, 1, 2, 3, 4, 5, 6]),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("idx_tracking_settings_org").on(table.orgId)],
);

/** Admin-facing tracking health alerts (deduped while open). */
export const trackingAlerts = pgTable(
  "tracking_alerts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    deviceId: text("device_id"),
    alertType: text("alert_type").notNull(),
    severity: text("severity").notNull().default("WARNING"),
    title: text("title").notNull(),
    message: text("message").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    isResolved: boolean("is_resolved").notNull().default(false),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedBy: uuid("resolved_by").references(() => users.id, { onDelete: "set null" }),
    notifiedAt: timestamp("notified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_tracking_alerts_org_created").on(table.orgId, table.createdAt),
    index("idx_tracking_alerts_agent_open").on(table.agentId, table.isResolved, table.createdAt),
    index("idx_tracking_alerts_type_open").on(table.alertType, table.isResolved),
  ],
);

/** Retention cleanup job audit (counts only — no deleted row payloads). */
export const trackingCleanupRuns = pgTable(
  "tracking_cleanup_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    jobId: text("job_id").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    locationRecordsDeleted: integer("location_records_deleted").notNull().default(0),
    callLogRecordsDeleted: integer("call_log_records_deleted").notNull().default(0),
    temporaryRecordsDeleted: integer("temporary_records_deleted").notNull().default(0),
    status: text("status").notNull().default("running"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_tracking_cleanup_runs_started").on(table.startedAt)],
);

/**
 * OS call-log metadata sync (Android when permitted).
 * Separate from CRM `call_records` (lead-linked dialer logs).
 */
export const agentCallLogs = pgTable(
  "agent_call_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: text("event_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    deviceId: text("device_id").notNull(),
    callLogId: text("call_log_id"),
    phoneNumber: text("phone_number"),
    callType: text("call_type").notNull(),
    callStartTime: timestamp("call_start_time", { withTimezone: true }).notNull(),
    callEndTime: timestamp("call_end_time", { withTimezone: true }),
    durationSeconds: integer("duration_seconds"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_agent_call_logs_user_event").on(table.userId, table.eventId),
    index("idx_agent_call_logs_user_start").on(table.userId, table.callStartTime),
    index("idx_agent_call_logs_start").on(table.callStartTime),
  ],
);

export const trackingAuditLogs = pgTable(
  "tracking_audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    adminId: uuid("admin_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    action: text("action").notNull(),
    agentId: uuid("agent_id").references(() => users.id, { onDelete: "set null" }),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_tracking_audit_admin_created").on(table.adminId, table.createdAt)],
);

export const leadAssignmentRules = pgTable(
  "lead_assignment_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    name: text("name").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    strategy: text("strategy").notNull().default("round_robin"),
    conditions: jsonb("conditions").$type<Record<string, unknown>>().notNull().default({}),
    assigneeIds: text("assignee_ids").array().notNull().default([]),
    priority: integer("priority").notNull().default(0),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("lead_assignment_rules_org_id_idx").on(table.orgId, table.isActive)],
);

export const assignmentRuleState = pgTable("assignment_rule_state", {
  ruleId: uuid("rule_id")
    .primaryKey()
    .references(() => leadAssignmentRules.id, { onDelete: "cascade" }),
  lastAssignedIndex: integer("last_assigned_index").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const emailLogs = pgTable(
  "email_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    leadId: uuid("lead_id").references(() => leads.id),
    sentBy: uuid("sent_by")
      .notNull()
      .references(() => users.id),
    toEmail: text("to_email").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    status: text("status").notNull().default("sent"),
    error: text("error"),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("email_logs_lead_id_idx").on(table.leadId),
    index("email_logs_org_id_idx").on(table.orgId),
  ],
);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    leadId: uuid("lead_id").references(() => leads.id),
    assignedTo: uuid("assigned_to").references(() => users.id),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    title: text("title").notNull(),
    description: text("description"),
    dueAt: timestamp("due_at", { withTimezone: true }),
    priority: text("priority").notNull().default("medium"),
    status: text("status").notNull().default("pending"),
    taskType: text("task_type").notNull().default("follow_up"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("tasks_priority_check", sql`${table.priority} in ('low', 'medium', 'high', 'urgent')`),
    check(
      "tasks_status_check",
      sql`${table.status} in ('pending', 'in_progress', 'completed', 'cancelled')`,
    ),
    check(
      "tasks_task_type_check",
      sql`${table.taskType} in ('call', 'meeting', 'follow_up', 'document', 'site_visit', 'other')`,
    ),
    index("tasks_org_id_idx").on(table.orgId),
    index("tasks_lead_id_idx").on(table.leadId),
    index("tasks_assigned_to_idx").on(table.assignedTo),
    index("tasks_due_at_idx").on(table.dueAt),
    index("tasks_status_idx").on(table.status),
    index("tasks_org_status_due_at_idx").on(table.orgId, table.status, table.dueAt),
  ],
);

export const pipelineStages = pgTable(
  "pipeline_stages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    name: text("name").notNull(),
    color: text("color").notNull().default("#6366f1"),
    position: integer("position").notNull().default(0),
    isDefault: boolean("is_default").notNull().default(false),
    mapsToStatus: text("maps_to_status"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("pipeline_stages_org_id_idx").on(table.orgId, table.position)],
);

export const googleCalendarTokens = pgTable("google_calendar_tokens", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id),
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  scope: text("scope"),
  calendarId: text("calendar_id").notNull().default("primary"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const userRolesRelations = relations(userRoles, () => ({}));

export const organizationsRelations = relations(organizations, ({ many }) => ({
  users: many(users),
  leads: many(leads),
  projects: many(projects),
  callRecords: many(callRecords),
  leadActivities: many(leadActivities),
  integrationSyncState: many(integrationSyncState),
}));

export const integrationSyncStateRelations = relations(integrationSyncState, ({ one }) => ({
  organization: one(organizations, {
    fields: [integrationSyncState.orgId],
    references: [organizations.id],
  }),
}));

export const agentLocationsRelations = relations(agentLocations, ({ one }) => ({
  user: one(users, {
    fields: [agentLocations.userId],
    references: [users.id],
  }),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  organization: one(organizations, {
    fields: [users.orgId],
    references: [organizations.id],
  }),
  assignedLeads: many(leads),
  assignedProjects: many(projects),
  callRecords: many(callRecords),
  leadActivities: many(leadActivities),
  auditLogs: many(auditLogs),
  notifications: many(notifications),
  locations: many(agentLocations),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  user: one(users, {
    fields: [notifications.userId],
    references: [users.id],
  }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  user: one(users, {
    fields: [auditLogs.userId],
    references: [users.id],
  }),
}));

export const leadsRelations = relations(leads, ({ one, many }) => ({
  organization: one(organizations, {
    fields: [leads.orgId],
    references: [organizations.id],
  }),
  assignee: one(users, {
    fields: [leads.assignedTo],
    references: [users.id],
  }),
  project: one(projects, {
    fields: [leads.projectId],
    references: [projects.id],
  }),
  callRecords: many(callRecords),
  activities: many(leadActivities),
  consents: many(tcfConsents),
  adLeads: many(adLeads),
  tasks: many(tasks),
}));

export const adLeadsRelations = relations(adLeads, ({ one }) => ({
  lead: one(leads, {
    fields: [adLeads.leadId],
    references: [leads.id],
  }),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  organization: one(organizations, {
    fields: [projects.orgId],
    references: [organizations.id],
  }),
  assignee: one(users, {
    fields: [projects.assignedTo],
    references: [users.id],
  }),
  leads: many(leads),
}));

export const callRecordsRelations = relations(callRecords, ({ one }) => ({
  organization: one(organizations, {
    fields: [callRecords.orgId],
    references: [organizations.id],
  }),
  user: one(users, {
    fields: [callRecords.userId],
    references: [users.id],
  }),
  lead: one(leads, {
    fields: [callRecords.leadId],
    references: [leads.id],
  }),
}));

export const leadActivitiesRelations = relations(leadActivities, ({ one }) => ({
  lead: one(leads, {
    fields: [leadActivities.leadId],
    references: [leads.id],
  }),
  organization: one(organizations, {
    fields: [leadActivities.orgId],
    references: [organizations.id],
  }),
  user: one(users, {
    fields: [leadActivities.userId],
    references: [users.id],
  }),
}));

export const tcfConsentsRelations = relations(tcfConsents, ({ one }) => ({
  lead: one(leads, {
    fields: [tcfConsents.leadId],
    references: [leads.id],
  }),
}));

export const tokenBlocklist = pgTable(
  "token_blocklist",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    jti: uuid("jti").notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("token_blocklist_jti_idx").on(table.jti),
    index("token_blocklist_expires_at_idx").on(table.expiresAt),
  ],
);

export const passwordHistory = pgTable(
  "password_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    passwordHash: text("password_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("password_history_user_id_idx").on(table.userId, table.createdAt)],
);

export const passwordResetTokens = pgTable(
  "password_reset_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: uuid("token").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("password_reset_tokens_token_unique").on(table.token),
    index("password_reset_tokens_user_id_idx").on(table.userId),
  ],
);

export const loginEvents = pgTable(
  "login_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    device: text("device").notNull(),
    locationCity: text("location_city"),
    locationCountry: text("location_country"),
    isNewDevice: boolean("is_new_device").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("login_events_user_id_idx").on(table.userId, table.createdAt)],
);

export const authRefreshSessions = pgTable(
  "auth_refresh_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    userAgent: text("user_agent"),
    ipAddress: text("ip_address"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("auth_refresh_sessions_token_hash_idx").on(table.tokenHash),
    index("auth_refresh_sessions_user_id_idx").on(table.userId),
    index("auth_refresh_sessions_expires_at_idx").on(table.expiresAt),
  ],
);

export const leadFollowUpExceptions = pgTable(
  "lead_follow_up_exceptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id),
    assignmentEpisodeId: uuid("assignment_episode_id").notNull(),
    createdBy: uuid("created_by").notNull(),
    assignedToAtCreation: uuid("assigned_to_at_creation").notNull(),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolutionActor: text("resolution_actor"),
    resolvedBy: uuid("resolved_by"),
    resolutionReason: text("resolution_reason"),
  },
  (table) => [
    check(
      "lead_follow_up_exceptions_reason_check",
      sql`(
        char_length(${table.reason}) between 1 and 1000
        and ${table.reason} = btrim(${table.reason}, chr(32) || chr(9) || chr(10) || chr(13) || chr(12) || chr(11))
        and ${table.reason} ~ '[^[:space:]]'
      ) is true`,
    ),
    check(
      "lead_follow_up_exceptions_duration_check",
      sql`(
        extract(epoch from (${table.expiresAt} - ${table.createdAt})) >= 3600
        and extract(epoch from (${table.expiresAt} - ${table.createdAt})) <= 604800
        and mod(extract(epoch from (${table.expiresAt} - ${table.createdAt})), 3600) = 0
      ) is true`,
    ),
    check(
      "lead_follow_up_exceptions_resolution_check",
      sql`(
        (
          ${table.resolvedAt} is null
          and ${table.resolutionActor} is null
          and ${table.resolvedBy} is null
          and ${table.resolutionReason} is null
        )
        or (
          ${table.resolvedAt} is not null
          and ${table.resolutionActor} is not null
          and ${table.resolutionReason} is not null
          and ${table.createdAt} is not null
          and ${table.expiresAt} is not null
          and ${table.resolvedAt} >= ${table.createdAt}
          and ${table.resolutionActor} in ('user', 'system')
          and ${table.resolutionReason} in (
            'reassigned',
            'follow_up_scheduled',
            'site_visit_scheduled',
            'expired',
            'status_changed',
            'lead_archived'
          )
          and (
            (${table.resolutionActor} = 'user' and ${table.resolvedBy} is not null)
            or (${table.resolutionActor} = 'system' and ${table.resolvedBy} is null)
          )
          and (
            ${table.resolutionReason} is distinct from 'expired'
            or ${table.resolvedAt} >= ${table.expiresAt}
          )
        )
      ) is true`,
    ),
    index("lead_follow_up_exceptions_lead_created_idx").on(
      table.leadId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    uniqueIndex("lead_follow_up_exceptions_one_unresolved_uidx")
      .on(table.leadId)
      .where(sql`${table.resolvedAt} is null`),
  ],
);

export const leadAssignments = pgTable(
  "lead_assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    fromAgentId: uuid("from_agent_id").references(() => users.id, { onDelete: "set null" }),
    toAgentId: uuid("to_agent_id")
      .notNull()
      .references(() => users.id),
    assignedBy: uuid("assigned_by")
      .notNull()
      .references(() => users.id),
    reason: text("reason"),
    assignedAt: timestamp("assigned_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("lead_assignments_lead_id_idx").on(table.leadId),
    index("lead_assignments_assigned_at_idx").on(table.assignedAt),
  ],
);

export const leadImportBatches = pgTable(
  "lead_import_batches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    uploadedBy: uuid("uploaded_by")
      .notNull()
      .references(() => users.id),
    fileName: text("file_name"),
    status: text("status").notNull().default("completed"),
    totalCount: integer("total_count").notNull().default(0),
    uniqueCount: integer("unique_count").notNull().default(0),
    createdCount: integer("created_count").notNull().default(0),
    updatedCount: integer("updated_count").notNull().default(0),
    skippedCount: integer("skipped_count").notNull().default(0),
    failedCount: integer("failed_count").notNull().default(0),
    invalidCount: integer("invalid_count").notNull().default(0),
    reportJson: jsonb("report_json").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    check(
      "lead_import_batches_status_check",
      sql`${table.status} in ('initiated', 'completed', 'failed')`,
    ),
    index("lead_import_batches_org_id_created_at_idx").on(table.orgId, table.createdAt),
  ],
);

export const leadImportBatchItems = pgTable(
  "lead_import_batch_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => leadImportBatches.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    rowNumber: integer("row_number").notNull(),
    outcome: text("outcome").notNull(),
    phone: text("phone"),
    message: text("message"),
  },
  (table) => [
    check(
      "lead_import_batch_items_outcome_check",
      sql`${table.outcome} in ('created', 'updated', 'skipped', 'failed')`,
    ),
    uniqueIndex("lead_import_batch_items_batch_row_idx").on(table.batchId, table.rowNumber),
    index("lead_import_batch_items_batch_id_idx").on(table.batchId),
    index("lead_import_batch_items_lead_id_idx").on(table.leadId),
  ],
);

export const siteVisits = pgTable(
  "site_visits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id),
    projectId: uuid("project_id").references(() => projects.id),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => users.id),
    visitDate: date("visit_date").notNull(),
    visitTime: text("visit_time").notNull(),
    duration: integer("duration").notNull().default(60),
    status: text("status").notNull().default("scheduled"),
    outcome: text("outcome"),
    outcomeNote: text("outcome_note"),
    notes: text("notes"),
    propertyAddress: text("property_address"),
    unitId: uuid("unit_id").references(() => projectUnits.id, { onDelete: "set null" }),
    tower: text("tower"),
    mapsLink: text("maps_link"),
    meetingLocation: text("meeting_location"),
    customerEmail: text("customer_email"),
    publicToken: text("public_token").notNull(),
    googleCalendarEventId: text("google_calendar_event_id"),
    googleCalendarUserId: uuid("google_calendar_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reminderSent: boolean("reminder_sent").notNull().default(false),
    remindersSent: jsonb("reminders_sent")
      .$type<{ tierMinutes: number; sentAt: string }[]>()
      .notNull()
      .default([]),
    confirmedByClient: boolean("confirmed_by_client").notNull().default(false),
    confirmedByClientAt: timestamp("confirmed_by_client_at", { withTimezone: true }),
    propertyName: text("property_name"),
    propertyLat: numeric("property_lat", { precision: 10, scale: 7 }),
    propertyLng: numeric("property_lng", { precision: 10, scale: 7 }),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    scheduledBy: uuid("scheduled_by").references(() => users.id, { onDelete: "set null" }),
    checkinAt: timestamp("checkin_at", { withTimezone: true }),
    checkinLat: numeric("checkin_lat", { precision: 10, scale: 7 }),
    checkinLng: numeric("checkin_lng", { precision: 10, scale: 7 }),
    distanceMeters: integer("distance_meters"),
    checkinVerified: boolean("checkin_verified").notNull().default(false),
    checkoutAt: timestamp("checkout_at", { withTimezone: true }),
    /** Minutes actually spent on site. `duration` remains the planned slot length. */
    durationMinutes: integer("duration_minutes"),
    customerPresent: text("customer_present"),
    companions: text("companions"),
    nextAction: text("next_action"),
    nextActionDate: timestamp("next_action_date", { withTimezone: true }),
    feedback: jsonb("feedback").$type<Record<string, unknown>>(),
    agentNotes: text("agent_notes"),
    visitPhotos: jsonb("visit_photos").$type<string[]>().notNull().default([]),
    customerSignature: text("customer_signature"),
    overdueAlertSent: boolean("overdue_alert_sent").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("site_visits_org_id_idx").on(table.orgId),
    index("site_visits_lead_id_idx").on(table.leadId),
    index("site_visits_agent_id_idx").on(table.agentId),
    index("site_visits_visit_date_idx").on(table.visitDate),
    uniqueIndex("site_visits_public_token_idx").on(table.publicToken),
    check(
      "site_visits_status_check",
      sql`${table.status} in ('scheduled', 'reminder_sent', 'checked_in', 'in_progress', 'completed', 'cancelled', 'no_show', 'rescheduled')`,
    ),
  ],
);

export const siteVisitFeedback = pgTable(
  "site_visit_feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    visitId: uuid("visit_id")
      .notNull()
      .references(() => siteVisits.id, { onDelete: "cascade" }),
    question: text("question").notNull(),
    answer: text("answer").notNull(),
    answerType: text("answer_type").notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("site_visit_feedback_visit_id_idx").on(table.visitId)],
);

export const propertyCheckinZones = pgTable(
  "property_checkin_zones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    propertyName: text("property_name").notNull(),
    address: text("address"),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    radiusMeters: integer("radius_meters").notNull().default(200),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("property_checkin_zones_org_id_idx").on(table.orgId),
    index("property_checkin_zones_project_id_idx").on(table.projectId),
  ],
);

export const visitReminders = pgTable(
  "visit_reminders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    visitId: uuid("visit_id")
      .notNull()
      .references(() => siteVisits.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }).notNull(),
    isSent: boolean("is_sent").notNull().default(false),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (table) => [
    check("visit_reminders_kind_check", sql`${table.kind} in ('24h', '2h', '30min', 'now')`),
    uniqueIndex("visit_reminders_visit_kind_idx").on(table.visitId, table.kind),
    index("visit_reminders_unsent_idx").on(table.isSent, table.scheduledFor),
  ],
);

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    name: text("name").notNull(),
    description: text("description"),
    fileKey: text("file_key").notNull(),
    fileUrl: text("file_url").notNull(),
    fileType: text("file_type").notNull(),
    fileSizeMb: numeric("file_size_mb", { precision: 10, scale: 3 }).notNull(),
    projectId: uuid("project_id").references(() => projects.id),
    uploadedBy: uuid("uploaded_by")
      .notNull()
      .references(() => users.id),
    originalName: text("original_name"),
    isGlobal: boolean("is_global").notNull().default(false),
    isPublic: boolean("is_public").notNull().default(false),
    category: text("category"),
    downloadCount: integer("download_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("documents_file_type_check", sql`${table.fileType} in ('pdf', 'image', 'other')`),
    check(
      "documents_category_check",
      sql`${table.category} is null or ${table.category} in ('brochure', 'floor_plan', 'price_list', 'other')`,
    ),
    index("documents_org_id_idx").on(table.orgId),
    index("documents_project_id_idx").on(table.projectId),
    index("documents_uploaded_by_idx").on(table.uploadedBy),
    index("documents_is_global_idx").on(table.isGlobal),
    index("documents_is_public_idx").on(table.isPublic),
  ],
);

export const leadDocumentShares = pgTable(
  "lead_document_shares",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id),
    sharedBy: uuid("shared_by")
      .notNull()
      .references(() => users.id),
    sharedVia: text("shared_via").notNull(),
    shareToken: text("share_token").notNull().unique(),
    sharedAt: timestamp("shared_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    viewedAt: timestamp("viewed_at", { withTimezone: true }),
  },
  (table) => [
    check(
      "lead_document_shares_shared_via_check",
      sql`${table.sharedVia} in ('whatsapp', 'email', 'link')`,
    ),
    index("lead_document_shares_lead_id_idx").on(table.leadId),
    index("lead_document_shares_document_id_idx").on(table.documentId),
    index("lead_document_shares_share_token_idx").on(table.shareToken),
    index("lead_document_shares_expires_at_idx").on(table.expiresAt),
  ],
);

export const documentAccessEvents = pgTable(
  "document_access_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    accessedAt: timestamp("accessed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("document_access_events_doc_time_idx").on(table.documentId, table.accessedAt)],
);

export const whatsappTemplates = pgTable(
  "whatsapp_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    name: text("name").notNull(),
    templateName: text("template_name").notNull(),
    language: text("language").notNull().default("en"),
    category: text("category").notNull(),
    variables: jsonb("variables").$type<string[]>().notNull().default([]),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("whatsapp_templates_org_template_lang_idx").on(
      table.orgId,
      table.templateName,
      table.language,
    ),
    index("whatsapp_templates_org_id_idx").on(table.orgId),
  ],
);

export const whatsappMessages = pgTable(
  "whatsapp_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id),
    sentBy: uuid("sent_by")
      .notNull()
      .references(() => users.id),
    templateId: uuid("template_id")
      .notNull()
      .references(() => whatsappTemplates.id),
    variables: jsonb("variables").$type<Record<string, unknown>>().notNull().default({}),
    waMessageId: text("wa_message_id"),
    status: text("status").notNull().default("sent"),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    readAt: timestamp("read_at", { withTimezone: true }),
    failedReason: text("failed_reason"),
  },
  (table) => [
    index("whatsapp_messages_lead_id_idx").on(table.leadId),
    index("whatsapp_messages_wa_message_id_idx").on(table.waMessageId),
    index("whatsapp_messages_org_id_idx").on(table.orgId),
  ],
);

export const messageTemplates = pgTable(
  "message_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    name: text("name").notNull(),
    content: text("content").notNull(),
    category: text("category").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("message_templates_org_id_idx").on(table.orgId),
    index("message_templates_org_active_idx").on(table.orgId, table.isActive),
    check(
      "message_templates_category_check",
      sql`${table.category} in ('greeting', 'project_details', 'follow_up', 'site_visit', 'custom')`,
    ),
  ],
);

export const securityAlerts = pgTable(
  "security_alerts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    alertType: text("alert_type").notNull(),
    details: jsonb("details").notNull().default({}),
    ipAddress: text("ip_address"),
    resolved: boolean("resolved").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("security_alerts_unresolved_idx").on(table.resolved, table.createdAt),
    index("security_alerts_user_id_idx").on(table.userId),
  ],
);

export const tasksRelations = relations(tasks, ({ one }) => ({
  organization: one(organizations, {
    fields: [tasks.orgId],
    references: [organizations.id],
  }),
  lead: one(leads, {
    fields: [tasks.leadId],
    references: [leads.id],
  }),
  assignee: one(users, {
    fields: [tasks.assignedTo],
    references: [users.id],
  }),
  creator: one(users, {
    fields: [tasks.createdBy],
    references: [users.id],
  }),
}));

/* ─── Meta Business Integration ─────────────────────────────────────────── */

/** OAuth / system-user tokens for Meta Graph API. */
export const facebookTokens = pgTable(
  "facebook_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    metaUserId: text("meta_user_id"),
    tokenType: text("token_type").notNull().default("user"),
    /** AES-GCM encrypted access token (enc:v1:...). */
    accessTokenEncrypted: text("access_token_encrypted").notNull(),
    refreshTokenEncrypted: text("refresh_token_encrypted"),
    scopes: text("scopes").array(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    tokenDataAccessExpiresAt: timestamp("token_data_access_expires_at", { withTimezone: true }),
    lastRefreshedAt: timestamp("last_refreshed_at", { withTimezone: true }),
    status: text("status").notNull().default("active"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "facebook_tokens_token_type_check",
      sql`${table.tokenType} in ('user', 'page', 'system')`,
    ),
    check(
      "facebook_tokens_status_check",
      sql`${table.status} in ('active', 'expired', 'revoked', 'error')`,
    ),
    index("facebook_tokens_org_id_idx").on(table.orgId),
    index("facebook_tokens_status_idx").on(table.orgId, table.status),
  ],
);

export const facebookBusinesses = pgTable(
  "facebook_businesses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    tokenId: uuid("token_id").references(() => facebookTokens.id, { onDelete: "set null" }),
    businessId: text("business_id").notNull(),
    name: text("name").notNull(),
    verificationStatus: text("verification_status"),
    isActive: boolean("is_active").notNull().default(true),
    connectedBy: uuid("connected_by").references(() => users.id, { onDelete: "set null" }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("facebook_businesses_org_business_id_uidx").on(table.orgId, table.businessId),
    index("facebook_businesses_org_id_idx").on(table.orgId),
  ],
);

export const facebookAccounts = pgTable(
  "facebook_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    businessId: uuid("business_id").references(() => facebookBusinesses.id, {
      onDelete: "set null",
    }),
    adAccountId: text("ad_account_id").notNull(),
    name: text("name").notNull(),
    currency: text("currency"),
    timezoneName: text("timezone_name"),
    accountStatus: integer("account_status"),
    isSelected: boolean("is_selected").notNull().default(true),
    isActive: boolean("is_active").notNull().default(true),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("facebook_accounts_org_ad_account_uidx").on(table.orgId, table.adAccountId),
    index("facebook_accounts_org_id_idx").on(table.orgId),
    index("facebook_accounts_business_id_idx").on(table.businessId),
  ],
);

export const facebookPages = pgTable(
  "facebook_pages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    businessId: uuid("business_id").references(() => facebookBusinesses.id, {
      onDelete: "set null",
    }),
    pageId: text("page_id").notNull(),
    name: text("name").notNull(),
    category: text("category"),
    accessTokenEncrypted: text("access_token_encrypted"),
    isSelected: boolean("is_selected").notNull().default(true),
    isActive: boolean("is_active").notNull().default(true),
    leadgenSubscribed: boolean("leadgen_subscribed").notNull().default(false),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("facebook_pages_org_page_id_uidx").on(table.orgId, table.pageId),
    index("facebook_pages_org_id_idx").on(table.orgId),
    index("facebook_pages_page_id_idx").on(table.pageId),
  ],
);

export const instagramAccounts = pgTable(
  "instagram_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    pageId: uuid("page_id").references(() => facebookPages.id, { onDelete: "cascade" }),
    igUserId: text("ig_user_id").notNull(),
    username: text("username"),
    name: text("name"),
    isActive: boolean("is_active").notNull().default(true),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("instagram_accounts_org_ig_user_uidx").on(table.orgId, table.igUserId),
    index("instagram_accounts_page_id_idx").on(table.pageId),
  ],
);

export const facebookForms = pgTable(
  "facebook_forms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    pageId: uuid("page_id")
      .notNull()
      .references(() => facebookPages.id, { onDelete: "cascade" }),
    formId: text("form_id").notNull(),
    name: text("name").notNull(),
    status: text("status"),
    locale: text("locale"),
    isSelected: boolean("is_selected").notNull().default(true),
    isActive: boolean("is_active").notNull().default(true),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    assigneeIds: text("assignee_ids").array().notNull().default([]),
    assignmentStrategy: text("assignment_strategy").notNull().default("round_robin"),
    lastAssignedIndex: integer("last_assigned_index").notNull().default(-1),
    questions: jsonb("questions").$type<unknown[]>().notNull().default([]),
    fieldMapping: jsonb("field_mapping").$type<Record<string, string>>().notNull().default({}),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("facebook_forms_org_form_id_uidx").on(table.orgId, table.formId),
    index("facebook_forms_page_id_idx").on(table.pageId),
    index("facebook_forms_org_id_idx").on(table.orgId),
    check(
      "facebook_forms_assignment_strategy_check",
      sql`${table.assignmentStrategy} in ('round_robin', 'first')`,
    ),
  ],
);

export const facebookPixels = pgTable(
  "facebook_pixels",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    businessId: uuid("business_id").references(() => facebookBusinesses.id, {
      onDelete: "set null",
    }),
    adAccountId: uuid("ad_account_id").references(() => facebookAccounts.id, {
      onDelete: "set null",
    }),
    pixelId: text("pixel_id").notNull(),
    name: text("name").notNull(),
    accessTokenEncrypted: text("access_token_encrypted"),
    isSelected: boolean("is_selected").notNull().default(true),
    isActive: boolean("is_active").notNull().default(true),
    isDefault: boolean("is_default").notNull().default(false),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("facebook_pixels_org_pixel_id_uidx").on(table.orgId, table.pixelId),
    index("facebook_pixels_org_id_idx").on(table.orgId),
  ],
);

export const facebookWebhooks = pgTable(
  "facebook_webhooks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    pageId: uuid("page_id").references(() => facebookPages.id, { onDelete: "set null" }),
    metaPageId: text("meta_page_id"),
    eventType: text("event_type").notNull().default("leadgen"),
    externalEventId: text("external_event_id"),
    dedupeKey: text("dedupe_key").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    signatureValid: boolean("signature_valid"),
    status: text("status").notNull().default("received"),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    errorMessage: text("error_message"),
    retryCount: integer("retry_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "facebook_webhooks_status_check",
      sql`${table.status} in ('received', 'queued', 'processing', 'processed', 'failed', 'duplicate', 'skipped')`,
    ),
    uniqueIndex("facebook_webhooks_org_dedupe_uidx").on(table.orgId, table.dedupeKey),
    index("facebook_webhooks_status_idx").on(table.orgId, table.status),
    index("facebook_webhooks_created_at_idx").on(table.createdAt.desc()),
  ],
);

export const facebookCampaigns = pgTable(
  "facebook_campaigns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    adAccountId: uuid("ad_account_id").references(() => facebookAccounts.id, {
      onDelete: "cascade",
    }),
    campaignId: text("campaign_id").notNull(),
    name: text("name").notNull(),
    status: text("status"),
    objective: text("objective"),
    dailyBudget: numeric("daily_budget", { precision: 14, scale: 2 }),
    lifetimeBudget: numeric("lifetime_budget", { precision: 14, scale: 2 }),
    startTime: timestamp("start_time", { withTimezone: true }),
    stopTime: timestamp("stop_time", { withTimezone: true }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    insights: jsonb("insights").$type<Record<string, unknown>>().notNull().default({}),
    insightsSyncedAt: timestamp("insights_synced_at", { withTimezone: true }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("facebook_campaigns_org_campaign_uidx").on(table.orgId, table.campaignId),
    index("facebook_campaigns_ad_account_idx").on(table.adAccountId),
  ],
);

export const facebookAdsets = pgTable(
  "facebook_adsets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    campaignId: uuid("campaign_id").references(() => facebookCampaigns.id, {
      onDelete: "cascade",
    }),
    adsetId: text("adset_id").notNull(),
    name: text("name").notNull(),
    status: text("status"),
    dailyBudget: numeric("daily_budget", { precision: 14, scale: 2 }),
    insights: jsonb("insights").$type<Record<string, unknown>>().notNull().default({}),
    insightsSyncedAt: timestamp("insights_synced_at", { withTimezone: true }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("facebook_adsets_org_adset_uidx").on(table.orgId, table.adsetId),
    index("facebook_adsets_campaign_idx").on(table.campaignId),
  ],
);

export const facebookAds = pgTable(
  "facebook_ads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    adsetId: uuid("adset_id").references(() => facebookAdsets.id, { onDelete: "cascade" }),
    adId: text("ad_id").notNull(),
    name: text("name").notNull(),
    status: text("status"),
    creativeId: text("creative_id"),
    insights: jsonb("insights").$type<Record<string, unknown>>().notNull().default({}),
    insightsSyncedAt: timestamp("insights_synced_at", { withTimezone: true }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("facebook_ads_org_ad_uidx").on(table.orgId, table.adId),
    index("facebook_ads_adset_idx").on(table.adsetId),
  ],
);

/** Meta lead mirror; CRM ingest dedupe remains on `ad_leads`. */
export const facebookLeads = pgTable(
  "facebook_leads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    leadgenId: text("leadgen_id").notNull(),
    pageId: text("page_id"),
    formId: text("form_id"),
    campaignId: text("campaign_id"),
    adsetId: text("adset_id"),
    adId: text("ad_id"),
    campaignName: text("campaign_name"),
    adsetName: text("adset_name"),
    adName: text("ad_name"),
    formName: text("form_name"),
    pageName: text("page_name"),
    pixelId: text("pixel_id"),
    fullName: text("full_name"),
    email: text("email"),
    phone: text("phone"),
    city: text("city"),
    state: text("state"),
    country: text("country"),
    zip: text("zip"),
    fbclid: text("fbclid"),
    fbc: text("fbc"),
    fbp: text("fbp"),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmContent: text("utm_content"),
    utmTerm: text("utm_term"),
    fieldData: jsonb("field_data").$type<Record<string, unknown>>().notNull().default({}),
    rawPayload: jsonb("raw_payload").$type<Record<string, unknown>>().notNull().default({}),
    createdTime: timestamp("created_time", { withTimezone: true }),
    ingestedAt: timestamp("ingested_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("facebook_leads_org_leadgen_uidx").on(table.orgId, table.leadgenId),
    index("facebook_leads_lead_id_idx").on(table.leadId),
    index("facebook_leads_campaign_id_idx").on(table.orgId, table.campaignId),
    index("facebook_leads_created_time_idx").on(table.orgId, table.createdTime.desc()),
  ],
);

export const facebookEvents = pgTable(
  "facebook_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    eventName: text("event_name").notNull(),
    source: text("source").notNull().default("webhook"),
    externalId: text("external_id"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    status: text("status").notNull().default("received"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("facebook_events_org_created_idx").on(table.orgId, table.createdAt.desc()),
    index("facebook_events_external_id_idx").on(table.orgId, table.externalId),
  ],
);

export const facebookLogs = pgTable(
  "facebook_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    level: text("level").notNull().default("info"),
    category: text("category").notNull(),
    message: text("message").notNull(),
    requestId: text("request_id"),
    latencyMs: integer("latency_ms"),
    context: jsonb("context").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("facebook_logs_level_check", sql`${table.level} in ('debug', 'info', 'warn', 'error')`),
    index("facebook_logs_org_created_idx").on(table.orgId, table.createdAt.desc()),
    index("facebook_logs_category_idx").on(table.orgId, table.category),
  ],
);

export const facebookConversionEvents = pgTable(
  "facebook_conversion_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    pixelId: text("pixel_id").notNull(),
    eventName: text("event_name").notNull(),
    eventId: text("event_id").notNull(),
    eventTime: timestamp("event_time", { withTimezone: true }).notNull(),
    actionSource: text("action_source").notNull().default("system_generated"),
    eventSourceUrl: text("event_source_url"),
    userData: jsonb("user_data").$type<Record<string, unknown>>().notNull().default({}),
    customData: jsonb("custom_data").$type<Record<string, unknown>>().notNull().default({}),
    status: text("status").notNull().default("pending"),
    httpStatus: integer("http_status"),
    responsePayload: jsonb("response_payload").$type<Record<string, unknown>>(),
    errorMessage: text("error_message"),
    retryCount: integer("retry_count").notNull().default(0),
    nextRetryAt: timestamp("next_retry_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "facebook_conversion_events_status_check",
      sql`${table.status} in ('pending', 'sent', 'failed', 'skipped', 'deduped')`,
    ),
    uniqueIndex("facebook_conversion_events_event_id_uidx").on(table.orgId, table.eventId),
    index("facebook_conversion_events_status_idx").on(table.orgId, table.status),
    index("facebook_conversion_events_lead_idx").on(table.leadId),
  ],
);

export const facebookSyncHistory = pgTable(
  "facebook_sync_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    syncType: text("sync_type").notNull(),
    status: text("status").notNull().default("running"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    recordsProcessed: integer("records_processed").notNull().default(0),
    recordsFailed: integer("records_failed").notNull().default(0),
    errorMessage: text("error_message"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  },
  (table) => [
    check(
      "facebook_sync_history_status_check",
      sql`${table.status} in ('running', 'success', 'partial', 'failed')`,
    ),
    index("facebook_sync_history_org_started_idx").on(table.orgId, table.startedAt.desc()),
  ],
);

export const facebookErrors = pgTable(
  "facebook_errors",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    source: text("source").notNull(),
    errorCode: text("error_code"),
    errorSubcode: text("error_subcode"),
    message: text("message").notNull(),
    context: jsonb("context").$type<Record<string, unknown>>().notNull().default({}),
    resolved: boolean("resolved").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("facebook_errors_org_created_idx").on(table.orgId, table.createdAt.desc()),
    index("facebook_errors_unresolved_idx").on(table.orgId, table.resolved),
  ],
);

export const facebookRateLimits = pgTable(
  "facebook_rate_limits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    endpoint: text("endpoint").notNull(),
    callCount: integer("call_count").notNull().default(0),
    estimatedTimeToRegainAccess: integer("estimated_time_to_regain_access"),
    appUsagePercent: numeric("app_usage_percent", { precision: 5, scale: 2 }),
    businessUsagePercent: numeric("business_usage_percent", { precision: 5, scale: 2 }),
    windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("facebook_rate_limits_org_endpoint_uidx").on(table.orgId, table.endpoint),
  ],
);

/**
 * Campaign templates for the WhatsApp Blaster.
 * Distinct from `whatsapp_templates` (Meta-approved 1:1 lead templates).
 */
export const whatsappBlastTemplates = pgTable(
  "whatsapp_blast_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    name: text("name").notNull(),
    body: text("body").notNull(),
    mediaUrl: text("media_url"),
    mediaType: text("media_type"),
    buttons: jsonb("buttons").$type<unknown[]>().notNull().default([]),
    questionFlow: jsonb("question_flow").$type<Record<string, unknown>>().notNull().default({}),
    thankYouMessage: text("thank_you_message"),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("whatsapp_blast_templates_org_id_idx").on(table.orgId)],
);

export const whatsappCampaigns = pgTable(
  "whatsapp_campaigns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    campaignCode: text("campaign_code").notNull(),
    name: text("name").notNull(),
    propertyId: uuid("property_id").references(() => projects.id),
    propertyName: text("property_name"),
    templateId: uuid("template_id").references(() => whatsappBlastTemplates.id),
    status: text("status").notNull().default("draft"),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    assignedAgentId: uuid("assigned_agent_id").references(() => users.id),
    sendingSpeed: text("sending_speed").notNull().default("safe"),
    dailyLimit: integer("daily_limit").notNull().default(500),
    sentToday: integer("sent_today").notNull().default(0),
    sentTodayDate: date("sent_today_date"),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
    totalContacts: integer("total_contacts").notNull().default(0),
    sentCount: integer("sent_count").notNull().default(0),
    failedCount: integer("failed_count").notNull().default(0),
    deliveredCount: integer("delivered_count").notNull().default(0),
    readCount: integer("read_count").notNull().default(0),
    repliedCount: integer("replied_count").notNull().default(0),
    interestedCount: integer("interested_count").notNull().default(0),
    notInterestedCount: integer("not_interested_count").notNull().default(0),
    leadsGenerated: integer("leads_generated").notNull().default(0),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("whatsapp_campaigns_org_code_uidx").on(table.orgId, table.campaignCode),
    index("whatsapp_campaigns_org_status_idx").on(table.orgId, table.status),
    check(
      "whatsapp_campaigns_status_check",
      sql`${table.status} in ('draft', 'scheduled', 'running', 'paused', 'completed')`,
    ),
    check(
      "whatsapp_campaigns_speed_check",
      sql`${table.sendingSpeed} in ('safe', 'normal', 'fast')`,
    ),
  ],
);

export const whatsappContacts = pgTable(
  "whatsapp_contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => whatsappCampaigns.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    city: text("city"),
    budget: text("budget"),
    status: text("status").notNull().default("pending"),
    isValid: boolean("is_valid").notNull().default(true),
    invalidReason: text("invalid_reason"),
    interestClickedAt: timestamp("interest_clicked_at", { withTimezone: true }),
    questionAnswers: jsonb("question_answers")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    currentQuestionId: text("current_question_id"),
    flowCompletedAt: timestamp("flow_completed_at", { withTimezone: true }),
    leadId: uuid("lead_id"),
    unreadCount: integer("unread_count").notNull().default(0),
    lastInboundAt: timestamp("last_inbound_at", { withTimezone: true }),
    lastOutboundAt: timestamp("last_outbound_at", { withTimezone: true }),
    lastWaMessageId: text("last_wa_message_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("whatsapp_contacts_campaign_idx").on(table.campaignId),
    index("whatsapp_contacts_phone_idx").on(table.orgId, table.phone),
    index("whatsapp_contacts_campaign_status_idx").on(table.campaignId, table.status),
    uniqueIndex("whatsapp_contacts_campaign_phone_uidx").on(table.campaignId, table.phone),
    check(
      "whatsapp_contacts_status_check",
      sql`${table.status} in ('pending', 'queued', 'sent', 'delivered', 'read', 'replied', 'interested', 'not_interested', 'invalid')`,
    ),
  ],
);

/**
 * Full chat history for blaster campaigns.
 * Distinct from `whatsapp_messages` (1:1 Meta template sends to CRM leads).
 */
export const whatsappBlastMessages = pgTable(
  "whatsapp_blast_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    campaignId: uuid("campaign_id").references(() => whatsappCampaigns.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").references(() => whatsappContacts.id, { onDelete: "cascade" }),
    waMessageId: text("wa_message_id"),
    direction: text("direction").notNull(),
    type: text("type").notNull(),
    content: text("content").notNull().default(""),
    status: text("status").notNull().default("queued"),
    failedReason: text("failed_reason"),
    leadId: uuid("lead_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("whatsapp_blast_messages_contact_idx").on(table.contactId, table.createdAt),
    index("whatsapp_blast_messages_wa_id_idx").on(table.waMessageId),
    index("whatsapp_blast_messages_campaign_idx").on(table.campaignId),
    check(
      "whatsapp_blast_messages_direction_check",
      sql`${table.direction} in ('outbound', 'inbound')`,
    ),
    check(
      "whatsapp_blast_messages_type_check",
      sql`${table.type} in ('template', 'text', 'button_reply', 'media')`,
    ),
    check(
      "whatsapp_blast_messages_status_check",
      sql`${table.status} in ('queued', 'sent', 'delivered', 'read', 'failed')`,
    ),
  ],
);

export const whatsappLeads = pgTable(
  "whatsapp_leads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    leadCode: text("lead_code").notNull(),
    campaignId: uuid("campaign_id").references(() => whatsappCampaigns.id, {
      onDelete: "set null",
    }),
    contactId: uuid("contact_id").references(() => whatsappContacts.id, { onDelete: "set null" }),
    contactPhone: text("contact_phone").notNull(),
    name: text("name").notNull(),
    budgetAnswer: text("budget_answer"),
    locationAnswer: text("location_answer"),
    timelineAnswer: text("timeline_answer"),
    allAnswers: jsonb("all_answers").$type<Record<string, unknown>>().notNull().default({}),
    sourceCampaign: text("source_campaign"),
    propertyName: text("property_name"),
    assignedAgentId: uuid("assigned_agent_id").references(() => users.id),
    status: text("status").notNull().default("new"),
    convertedToLeadId: uuid("converted_to_lead_id").references(() => leads.id),
    interestAt: timestamp("interest_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("whatsapp_leads_org_code_uidx").on(table.orgId, table.leadCode),
    index("whatsapp_leads_org_status_idx").on(table.orgId, table.status),
    index("whatsapp_leads_campaign_idx").on(table.campaignId),
    index("whatsapp_leads_phone_idx").on(table.orgId, table.contactPhone),
    check(
      "whatsapp_leads_status_check",
      sql`${table.status} in ('new', 'contacted', 'converted', 'lost')`,
    ),
  ],
);

export const facebookTokensRelations = relations(facebookTokens, ({ one, many }) => ({
  organization: one(organizations, {
    fields: [facebookTokens.orgId],
    references: [organizations.id],
  }),
  user: one(users, {
    fields: [facebookTokens.userId],
    references: [users.id],
  }),
  businesses: many(facebookBusinesses),
}));

export const facebookBusinessesRelations = relations(facebookBusinesses, ({ one, many }) => ({
  organization: one(organizations, {
    fields: [facebookBusinesses.orgId],
    references: [organizations.id],
  }),
  token: one(facebookTokens, {
    fields: [facebookBusinesses.tokenId],
    references: [facebookTokens.id],
  }),
  accounts: many(facebookAccounts),
  pages: many(facebookPages),
  pixels: many(facebookPixels),
}));

export const facebookAccountsRelations = relations(facebookAccounts, ({ one, many }) => ({
  organization: one(organizations, {
    fields: [facebookAccounts.orgId],
    references: [organizations.id],
  }),
  business: one(facebookBusinesses, {
    fields: [facebookAccounts.businessId],
    references: [facebookBusinesses.id],
  }),
  campaigns: many(facebookCampaigns),
}));

export const facebookPagesRelations = relations(facebookPages, ({ one, many }) => ({
  organization: one(organizations, {
    fields: [facebookPages.orgId],
    references: [organizations.id],
  }),
  business: one(facebookBusinesses, {
    fields: [facebookPages.businessId],
    references: [facebookBusinesses.id],
  }),
  forms: many(facebookForms),
  instagramAccounts: many(instagramAccounts),
}));

export const facebookFormsRelations = relations(facebookForms, ({ one }) => ({
  page: one(facebookPages, {
    fields: [facebookForms.pageId],
    references: [facebookPages.id],
  }),
}));

export const facebookLeadsRelations = relations(facebookLeads, ({ one }) => ({
  lead: one(leads, {
    fields: [facebookLeads.leadId],
    references: [leads.id],
  }),
}));

export const facebookConversionEventsRelations = relations(facebookConversionEvents, ({ one }) => ({
  lead: one(leads, {
    fields: [facebookConversionEvents.leadId],
    references: [leads.id],
  }),
}));

/** Central unassigned contact pool. Phones are unique per org and access-controlled. */
export const contactPool = pgTable(
  "contact_pool",
  {
    contactId: uuid("contact_id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    uploadBatchId: uuid("upload_batch_id"),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    phoneHash: text("phone_hash").notNull(),
    alternatePhone: text("alternate_phone"),
    email: text("email"),
    city: text("city"),
    locality: text("locality"),
    budget: numeric("budget", { precision: 14, scale: 2 }),
    budgetLabel: text("budget_label"),
    propertyType: text("property_type"),
    bedrooms: text("bedrooms"),
    source: text("source"),
    notes: text("notes"),
    status: text("status").notNull().default("unassigned"),
    assignedToAgentId: uuid("assigned_to_agent_id").references(() => users.id, {
      onDelete: "set null",
    }),
    assignedAt: timestamp("assigned_at", { withTimezone: true }),
    calledAt: timestamp("called_at", { withTimezone: true }),
    callOutcome: text("call_outcome"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    uploadedByAdminId: uuid("uploaded_by_admin_id").references(() => users.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    uniqueIndex("contact_pool_org_phone_uidx").on(table.orgId, table.phone),
    index("contact_pool_org_status_created_idx").on(table.orgId, table.status, table.createdAt),
    index("contact_pool_batch_idx").on(table.uploadBatchId),
    index("contact_pool_assigned_agent_idx").on(table.assignedToAgentId),
    check(
      "contact_pool_status_check",
      sql`${table.status} in ('unassigned','assigned','called','interested','not_interested','callback','dnc','invalid')`,
    ),
    check(
      "contact_pool_property_type_check",
      sql`${table.propertyType} is null or ${table.propertyType} in ('apartment','villa','plot')`,
    ),
  ],
);

export const uploadBatches = pgTable(
  "upload_batches",
  {
    batchId: uuid("batch_id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    batchName: text("batch_name").notNull(),
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
    fileName: text("file_name").notNull(),
    totalRecords: integer("total_records").notNull().default(0),
    processedRecords: integer("processed_records").notNull().default(0),
    validRecords: integer("valid_records").notNull().default(0),
    duplicateRecords: integer("duplicate_records").notNull().default(0),
    invalidRecords: integer("invalid_records").notNull().default(0),
    status: text("status").notNull().default("processing"),
    priority: integer("priority").notNull().default(0),
    errorMessage: text("error_message"),
  },
  (table) => [
    index("upload_batches_org_uploaded_idx").on(table.orgId, table.uploadedAt.desc()),
    check(
      "upload_batches_status_check",
      sql`${table.status} in ('processing','completed','failed')`,
    ),
  ],
);

export const uploadInvalidRows = pgTable(
  "upload_invalid_rows",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => uploadBatches.batchId, { onDelete: "cascade" }),
    rowNumber: integer("row_number").notNull(),
    raw: jsonb("raw").$type<Record<string, unknown>>().notNull().default({}),
    reason: text("reason").notNull(),
  },
  (table) => [index("upload_invalid_rows_batch_idx").on(table.batchId)],
);

export const agentDataRequests = pgTable(
  "agent_data_requests",
  {
    requestId: uuid("request_id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    contactsRequested: integer("contacts_requested").notNull(),
    contactsAssigned: integer("contacts_assigned").notNull().default(0),
    status: text("status").notNull(),
    denialReason: text("denial_reason"),
    filtersApplied: jsonb("filters_applied").$type<Record<string, unknown>>().notNull().default({}),
  },
  (table) => [
    index("agent_data_requests_agent_requested_idx").on(table.agentId, table.requestedAt.desc()),
    check(
      "agent_data_requests_status_check",
      sql`${table.status} in ('pending','fulfilled','partial','denied')`,
    ),
  ],
);

export const agentCallingLimits = pgTable("agent_calling_limits", {
  agentId: uuid("agent_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id),
  maxDailyLimit: integer("max_daily_limit").notNull().default(200),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const agentDailyLimits = pgTable(
  "agent_daily_limits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    contactsRequestedToday: integer("contacts_requested_today").notNull().default(0),
    contactsCalledToday: integer("contacts_called_today").notNull().default(0),
    maxDailyLimit: integer("max_daily_limit").notNull().default(200),
    lastRequestAt: timestamp("last_request_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("agent_daily_limits_agent_date_uidx").on(table.agentId, table.date),
    index("agent_daily_limits_date_idx").on(table.date),
  ],
);

/** Bucket 1 — temporary calling list. Soft-deleted rows stay for audit and are hidden from every list. */
export const agentCallingData = pgTable(
  "agent_calling_data",
  {
    recordId: uuid("record_id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    contactPoolId: uuid("contact_pool_id")
      .notNull()
      .references(() => contactPool.contactId),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    assignedAt: timestamp("assigned_at", { withTimezone: true }).notNull().defaultNow(),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    city: text("city"),
    budget: text("budget"),
    propertyType: text("property_type"),
    bedrooms: text("bedrooms"),
    status: text("status").notNull().default("pending"),
    callAttempts: integer("call_attempts").notNull().default(0),
    lastCalledAt: timestamp("last_called_at", { withTimezone: true }),
    callbackScheduledAt: timestamp("callback_scheduled_at", { withTimezone: true }),
    callbackNotifiedAt: timestamp("callback_notified_at", { withTimezone: true }),
    callNotes: text("call_notes"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    deletedReason: text("deleted_reason"),
  },
  (table) => [
    index("agent_calling_data_agent_active_idx").on(table.agentId, table.status),
    index("agent_calling_data_callback_idx").on(table.callbackScheduledAt),
    check(
      "agent_calling_data_status_check",
      sql`${table.status} in ('pending','callback','retry','interested','not_interested','invalid','dnc')`,
    ),
    check(
      "agent_calling_data_attempts_check",
      sql`${table.callAttempts} >= 0 and ${table.callAttempts} <= 3`,
    ),
  ],
);

export const contactCallLogs = pgTable(
  "contact_call_logs",
  {
    logId: uuid("log_id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contactPool.contactId),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    recordId: uuid("record_id").references(() => agentCallingData.recordId, {
      onDelete: "set null",
    }),
    calledAt: timestamp("called_at", { withTimezone: true }).notNull().defaultNow(),
    durationSeconds: integer("duration_seconds").notNull().default(0),
    outcome: text("outcome").notNull(),
    callbackScheduledAt: timestamp("callback_scheduled_at", { withTimezone: true }),
    notes: text("notes"),
    leadCreated: boolean("lead_created").notNull().default(false),
    leadId: uuid("lead_id").references(() => leads.id),
  },
  (table) => [
    index("contact_call_logs_agent_called_idx").on(table.agentId, table.calledAt.desc()),
    index("contact_call_logs_contact_idx").on(table.contactId),
    check(
      "contact_call_logs_outcome_check",
      sql`${table.outcome} in ('interested','not_interested','callback','no_answer','busy','invalid','dnc')`,
    ),
  ],
);

export const dncPhones = pgTable(
  "dnc_phones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    phone: text("phone").notNull(),
    phoneHash: text("phone_hash").notNull(),
    reason: text("reason"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("dnc_phones_org_phone_uidx").on(table.orgId, table.phone)],
);

export const contactPoolSettings = pgTable("contact_pool_settings", {
  orgId: uuid("org_id")
    .primaryKey()
    .references(() => organizations.id),
  requestsPaused: boolean("requests_paused").notNull().default(false),
  pausedAt: timestamp("paused_at", { withTimezone: true }),
  pausedBy: uuid("paused_by").references(() => users.id, { onDelete: "set null" }),
  lowPoolThreshold: integer("low_pool_threshold").notNull().default(500),
  costPerContact: numeric("cost_per_contact", { precision: 14, scale: 2 }),
  lastLowPoolAlertAt: timestamp("last_low_pool_alert_at", { withTimezone: true }),
  lastLimitResetDate: date("last_limit_reset_date", { mode: "string" }),
  lastMorningReminderDate: date("last_morning_reminder_date", { mode: "string" }),
  lastEveningSummaryDate: date("last_evening_summary_date", { mode: "string" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Sales transaction closure. Distinct from tcf_consents (call/SMS/email consent). */
export const transactionClosures = pgTable(
  "transaction_closures",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    tcfCode: text("tcf_code").notNull(),
    status: text("status").notNull().default("draft"),
    segment: text("segment"),
    channel: text("channel"),
    currency: text("currency").notNull().default("INR"),
    coolOffEndDate: date("cool_off_end_date"),
    productName: text("product_name"),
    dealClosureDate: date("deal_closure_date"),
    clientAccess: boolean("client_access").notNull().default(false),
    initialPaymentVerified: boolean("initial_payment_verified").notNull().default(false),
    invoiceStatus: text("invoice_status").notNull().default("not_raised"),
    netRevenue: numeric("net_revenue", { precision: 14, scale: 2 }).notNull().default("0"),
    convertible: boolean("convertible").notNull().default(false),
    bookingId: uuid("booking_id").references(() => salesBookings.id, { onDelete: "restrict" }),
    collectionReconciledAt: timestamp("collection_reconciled_at", { withTimezone: true }),
    primaryApplicant: text("primary_applicant"),
    clientMobile: text("client_mobile"),
    form: jsonb("form").$type<Record<string, unknown>>().notNull().default({}),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    rejectionReason: text("rejection_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("transaction_closures_org_code_uidx").on(table.orgId, table.tcfCode),
    index("transaction_closures_org_status_idx").on(table.orgId, table.status, table.createdAt),
    check(
      "transaction_closures_status_check",
      sql`${table.status} in ('draft', 'pending_approval', 'approved', 'rejected')`,
    ),
    check(
      "transaction_closures_invoice_status_check",
      sql`${table.invoiceStatus} in ('not_raised', 'raised', 'collected')`,
    ),
    check(
      "transaction_closures_net_revenue_finite_check",
      sql`${table.netRevenue} <> 'NaN'::numeric`,
    ),
  ],
);

export const transactionClosureShares = pgTable(
  "transaction_closure_shares",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tcfId: uuid("tcf_id")
      .notNull()
      .references(() => transactionClosures.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    employeeName: text("employee_name").notNull(),
    sharePercent: numeric("share_percent", { precision: 6, scale: 2 }).notNull(),
  },
  (table) => [
    index("transaction_closure_shares_tcf_idx").on(table.tcfId),
    index("transaction_closure_shares_user_idx").on(table.userId),
    check(
      "transaction_closure_shares_percent_finite_check",
      sql`${table.sharePercent} <> 'NaN'::numeric`,
    ),
  ],
);

export const transactionClosureEvents = pgTable(
  "transaction_closure_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tcfId: uuid("tcf_id")
      .notNull()
      .references(() => transactionClosures.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("transaction_closure_events_tcf_idx").on(table.tcfId, table.createdAt)],
);

export const incentiveProfiles = pgTable("incentive_profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id),
  band: text("band"),
  designation: text("designation"),
  monthlyBasic: numeric("monthly_basic", { precision: 14, scale: 2 }).notNull().default("0"),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const incentiveDisbursements = pgTable(
  "incentive_disbursements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    quarterKey: text("quarter_key").notNull(),
    earnedAmount: numeric("earned_amount", { precision: 14, scale: 2 }).notNull().default("0"),
    cashAmount: numeric("cash_amount", { precision: 14, scale: 2 }).notNull().default("0"),
    esopAmount: numeric("esop_amount", { precision: 14, scale: 2 }).notNull().default("0"),
    disbursedBy: uuid("disbursed_by").references(() => users.id, { onDelete: "set null" }),
    disbursedAt: timestamp("disbursed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("incentive_disbursements_user_quarter_uidx").on(table.userId, table.quarterKey),
  ],
);

export type IncentiveApprovalDeal = {
  tcfCode: string;
  propertyName: string | null;
  dealValue: number;
  nr: number;
  closedOn: string | null;
  invoiceStatus: string;
};

export const incentiveApprovals = pgTable(
  "incentive_approvals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    monthKey: text("month_key").notNull(),
    quarterKey: text("quarter_key").notNull(),
    employeeName: text("employee_name").notNull(),
    designation: text("designation"),
    band: text("band"),
    monthlySalary: numeric("monthly_salary", { precision: 14, scale: 2 }).notNull().default("0"),
    eligibilityTarget: numeric("eligibility_target", { precision: 14, scale: 2 })
      .notNull()
      .default("0"),
    nrAchieved: numeric("nr_achieved", { precision: 14, scale: 2 }).notNull().default("0"),
    achievementPercent: numeric("achievement_percent", { precision: 8, scale: 2 })
      .notNull()
      .default("0"),
    incentiveTillTarget: numeric("incentive_till_target", { precision: 14, scale: 2 })
      .notNull()
      .default("0"),
    incentiveAboveTarget: numeric("incentive_above_target", { precision: 14, scale: 2 })
      .notNull()
      .default("0"),
    grossIncentive: numeric("gross_incentive", { precision: 14, scale: 2 }).notNull().default("0"),
    cashAmount: numeric("cash_amount", { precision: 14, scale: 2 }).notNull().default("0"),
    esopAmount: numeric("esop_amount", { precision: 14, scale: 2 }).notNull().default("0"),
    n1Bonus: numeric("n1_bonus", { precision: 14, scale: 2 }).notNull().default("0"),
    totalPayable: numeric("total_payable", { precision: 14, scale: 2 }).notNull().default("0"),
    status: text("status").notNull().default("pending_admin_approval"),
    rejectionReason: text("rejection_reason"),
    approvedBy: uuid("approved_by").references(() => users.id, { onDelete: "set null" }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    disbursedAt: timestamp("disbursed_at", { withTimezone: true }),
    calculatedAt: timestamp("calculated_at", { withTimezone: true }).notNull().defaultNow(),
    details: jsonb("details").$type<{ deals?: IncentiveApprovalDeal[] }>().notNull().default({}),
  },
  (table) => [
    uniqueIndex("incentive_approvals_user_month_uidx").on(table.userId, table.monthKey),
    index("incentive_approvals_org_status_idx").on(table.orgId, table.status, table.monthKey),
    index("incentive_approvals_quarter_idx").on(table.orgId, table.quarterKey),
    check(
      "incentive_approvals_status_check",
      sql`${table.status} in ('pending_admin_approval', 'approved', 'rejected', 'disbursed')`,
    ),
  ],
);

export type AppraisalApprovalDeal = {
  tcfCode: string;
  propertyName: string | null;
  dealValue: number;
  nr: number;
  closedOn: string | null;
  invoiceRaised: boolean;
  paymentCollected: boolean;
  /** Immutable booking credited for this unit. Omitted when ownership is unknown. */
  bookingId?: string;
};

export const appraisalApprovals = pgTable(
  "appraisal_approvals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    quarterKey: text("quarter_key").notNull(),
    employeeName: text("employee_name").notNull(),
    designation: text("designation"),
    band: text("band"),
    requiredSales: numeric("required_sales", { precision: 8, scale: 2 }),
    requiredUnits: numeric("required_units", { precision: 8, scale: 2 }),
    achievedSales: numeric("achieved_sales", { precision: 8, scale: 2 }).notNull().default("0"),
    achievedUnits: numeric("achieved_units", { precision: 8, scale: 2 }).notNull().default("0"),
    eligible: boolean("eligible").notNull().default(false),
    currentSalary: numeric("current_salary", { precision: 14, scale: 2 }).notNull().default("0"),
    hikePercent: numeric("hike_percent", { precision: 6, scale: 4 }).notNull().default("0"),
    newSalary: numeric("new_salary", { precision: 14, scale: 2 }).notNull().default("0"),
    incrementAmount: numeric("increment_amount", { precision: 14, scale: 2 })
      .notNull()
      .default("0"),
    status: text("status").notNull().default("pending_admin_approval"),
    rejectionReason: text("rejection_reason"),
    approvedBy: uuid("approved_by").references(() => users.id, { onDelete: "set null" }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    effectiveFrom: date("effective_from"),
    salaryAppliedAt: timestamp("salary_applied_at", { withTimezone: true }),
    deals: jsonb("deals").$type<AppraisalApprovalDeal[]>().notNull().default([]),
    calculatedAt: timestamp("calculated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("appraisal_approvals_user_quarter_uidx").on(table.userId, table.quarterKey),
    index("appraisal_approvals_org_status_idx").on(table.orgId, table.status, table.quarterKey),
    check(
      "appraisal_approvals_status_check",
      sql`${table.status} in ('pending_admin_approval', 'approved', 'rejected', 'salary_applied')`,
    ),
  ],
);

export const salaryHistory = pgTable(
  "salary_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    previousSalary: numeric("previous_salary", { precision: 14, scale: 2 }).notNull().default("0"),
    newSalary: numeric("new_salary", { precision: 14, scale: 2 }).notNull().default("0"),
    incrementAmount: numeric("increment_amount", { precision: 14, scale: 2 })
      .notNull()
      .default("0"),
    reason: text("reason").notNull(),
    appraisalId: uuid("appraisal_id").references(() => appraisalApprovals.id, {
      onDelete: "set null",
    }),
    effectiveFrom: date("effective_from"),
    appliedAt: timestamp("applied_at", { withTimezone: true }).notNull().defaultNow(),
    changedBy: uuid("changed_by").references(() => users.id, { onDelete: "set null" }),
  },
  (table) => [index("salary_history_user_idx").on(table.userId, table.appliedAt)],
);

/** Yesterday's ranks so leaderboard trends survive process restarts. */
export const leaderboardRankSnapshots = pgTable(
  "leaderboard_rank_snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    periodKey: text("period_key").notNull(),
    scopeKey: text("scope_key").notNull(),
    rank: integer("rank").notNull(),
    snapshotDate: date("snapshot_date").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("leaderboard_rank_snapshots_uidx").on(
      table.userId,
      table.periodKey,
      table.scopeKey,
      table.snapshotDate,
    ),
    index("leaderboard_rank_snapshots_lookup_idx").on(
      table.periodKey,
      table.scopeKey,
      table.snapshotDate,
    ),
  ],
);

export const agentBadges = pgTable(
  "agent_badges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    badgeType: text("badge_type").notNull(),
    earnedAt: timestamp("earned_at", { withTimezone: true }).notNull().defaultNow(),
    periodMonth: integer("period_month"),
    periodYear: integer("period_year"),
    periodQuarter: integer("period_quarter"),
  },
  (table) => [index("agent_badges_agent_idx").on(table.agentId, table.earnedAt)],
);

export const leaderboardAnnouncements = pgTable(
  "leaderboard_announcements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    kind: text("kind").notNull(),
    body: text("body").notNull(),
    active: boolean("active").notNull().default(true),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("leaderboard_announcements_org_idx").on(table.orgId, table.kind, table.active),
    check(
      "leaderboard_announcements_kind_check",
      sql`${table.kind} in ('announcement', 'challenge')`,
    ),
  ],
);

export {
  appraisalSaleCredits,
  commissionCollections,
  employeeFinancePeriods,
  financialAdjustments,
  teamMembershipPeriods,
} from "./phase9Finance.js";
