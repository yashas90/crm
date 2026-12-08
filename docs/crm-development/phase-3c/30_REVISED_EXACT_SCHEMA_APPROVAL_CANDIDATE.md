# Revised schema candidate

Superseded for the personal SIM path by `60_EXACT_PERSONAL_SIM_SCHEMA_APPROVAL_CANDIDATE.md`. The SQL below is the historical provider-shaped candidate. Do not apply it.

Provisional. Not submitted for approval. Not migration 0074. Do not add a file under `packages/db/migrations` and do not edit `packages/db/src/schema/index.ts`.

`contact_receipt_at` on the escalation row means the first authenticated qualifying read, not an inbox arrival. `telephony_provider_events.received_at` stays an untrusted callback time. A lost connect response must not fill `provider_call_sid` from a `From`/`To` search. Which columns depend on unverified provider behavior is listed in `35_PROVIDER_VERIFICATION_PROTOCOL.md`. The SQL below is unchanged and still not approvable.

Journal idx 73 remains `0073_lead_follow_up_exceptions`. The next hand-written tag would be `0074_assignment_escalation`. Phase 3C.1V must confirm the unverified Exotel reads in `26_EXOTEL_CAPABILITY_AND_PROVENANCE_REVIEW.md` before anyone treats this SQL as an approval candidate. The forced-null verification check from `19_EXACT_SCHEMA_APPROVAL_CANDIDATE.md` is withdrawn because it would make the hybrid channel impossible. The lifecycle checks below replace it.

No existing rows are updated. `enabled` defaults false. No backfill. `CREATE TABLE` locks only the new names. `assignee_id`, `actor_id`, and `escalation_manager_id` have no user foreign key, matching follow-up exceptions, so user delete is not blocked. `lead_id` is `ON DELETE RESTRICT`. Leads are soft-deleted.

Cross-organization equality is checked in the transaction that holds the lead lock. Foreign keys do not prove it.

```sql
CREATE TABLE escalation_schedules (
  org_id uuid PRIMARY KEY REFERENCES organizations(id),
  timezone text NOT NULL,
  working_days smallint[] NOT NULL,
  opens_at time NOT NULL,
  closes_at time NOT NULL,
  version integer NOT NULL DEFAULT 1,
  enabled boolean NOT NULL DEFAULT false,
  activated_at timestamptz,
  disabled_at timestamptz,
  updated_by uuid,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT escalation_schedules_timezone_check CHECK (
    (char_length(timezone) BETWEEN 1 AND 64) IS TRUE
  ),
  CONSTRAINT escalation_schedules_days_check CHECK (
    (
      cardinality(working_days) >= 1
      AND working_days <@ ARRAY[0, 1, 2, 3, 4, 5, 6]::smallint[]
    ) IS TRUE
  ),
  CONSTRAINT escalation_schedules_hours_check CHECK (
    (opens_at < closes_at) IS TRUE
  ),
  CONSTRAINT escalation_schedules_activation_check CHECK (
    (
      (enabled = false AND activated_at IS NULL)
      OR (enabled = true AND activated_at IS NOT NULL)
    ) IS TRUE
  )
);

CREATE TABLE lead_assignment_escalations (
  assignment_episode_id uuid PRIMARY KEY,
  org_id uuid NOT NULL REFERENCES organizations(id),
  lead_id uuid NOT NULL REFERENCES leads(id) ON DELETE RESTRICT,
  assignee_id uuid NOT NULL,
  started_at timestamptz NOT NULL,
  due_at timestamptz NOT NULL,
  schedule_version integer NOT NULL,
  schedule_snapshot jsonb NOT NULL,
  verified_contact_evidence_id uuid,
  contact_receipt_at timestamptz,
  contact_processed_at timestamptz,
  contact_classification text,
  escalated_at timestamptz,
  escalation_manager_id uuid,
  missing_manager boolean NOT NULL DEFAULT false,
  missing_manager_at timestamptz,
  notification_id uuid REFERENCES notifications(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  resolution_reason text,
  created_at timestamptz NOT NULL,
  CONSTRAINT lead_assignment_escalations_due_check CHECK ((due_at >= started_at) IS TRUE),
  CONSTRAINT lead_assignment_escalations_contact_check CHECK (
    (
      (
        contact_receipt_at IS NULL
        AND contact_processed_at IS NULL
        AND contact_classification IS NULL
        AND verified_contact_evidence_id IS NULL
      )
      OR (
        contact_receipt_at IS NOT NULL
        AND contact_processed_at IS NOT NULL
        AND verified_contact_evidence_id IS NOT NULL
        AND contact_receipt_at >= started_at
        AND contact_processed_at >= contact_receipt_at
        AND contact_classification IN ('timely', 'timely_processed_late', 'late')
      )
    ) IS TRUE
  ),
  CONSTRAINT lead_assignment_escalations_escalation_check CHECK (
    (
      (
        escalated_at IS NULL
        AND notification_id IS NULL
        AND missing_manager = false
        AND missing_manager_at IS NULL
        AND escalation_manager_id IS NULL
      )
      OR (
        escalated_at IS NOT NULL
        AND escalated_at >= started_at
        AND (
          (
            missing_manager = false
            AND escalation_manager_id IS NOT NULL
            AND notification_id IS NOT NULL
          )
          OR (
            missing_manager = true
            AND escalation_manager_id IS NULL
            AND notification_id IS NULL
            AND missing_manager_at IS NOT NULL
          )
        )
      )
    ) IS TRUE
  ),
  CONSTRAINT lead_assignment_escalations_resolution_check CHECK (
    (
      (resolved_at IS NULL AND resolution_reason IS NULL)
      OR (
        resolved_at IS NOT NULL
        AND resolved_at >= started_at
        AND resolution_reason IN ('contact_attempt', 'reassigned', 'unassigned', 'archived')
      )
    ) IS TRUE
  )
);

CREATE UNIQUE INDEX lead_assignment_escalations_notification_uidx
  ON lead_assignment_escalations (notification_id)
  WHERE notification_id IS NOT NULL;

CREATE UNIQUE INDEX lead_assignment_escalations_evidence_uidx
  ON lead_assignment_escalations (verified_contact_evidence_id)
  WHERE verified_contact_evidence_id IS NOT NULL;

CREATE INDEX lead_assignment_escalations_lead_started_idx
  ON lead_assignment_escalations (lead_id, started_at DESC);

CREATE INDEX lead_assignment_escalations_due_idx
  ON lead_assignment_escalations (due_at, assignment_episode_id)
  WHERE resolved_at IS NULL
    AND escalated_at IS NULL
    AND missing_manager = false;

CREATE INDEX lead_assignment_escalations_missing_manager_idx
  ON lead_assignment_escalations (missing_manager_at, assignment_episode_id)
  WHERE missing_manager = true
    AND resolved_at IS NULL
    AND notification_id IS NULL;

CREATE TABLE call_attempt_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id),
  lead_id uuid NOT NULL REFERENCES leads(id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL,
  assignment_episode_id uuid NOT NULL REFERENCES lead_assignment_escalations(assignment_episode_id),
  destination_e164 text NOT NULL,
  agent_e164 text NOT NULL,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  dispatch_state text NOT NULL,
  provider text,
  provider_account_sid text,
  provider_call_sid text,
  customer_leg_id text,
  dispatch_claimed_at timestamptz,
  provider_accepted_at timestamptz,
  unknown_at timestamptz,
  superseded_at timestamptz,
  failed_at timestamptz,
  CONSTRAINT call_attempt_sessions_window_check CHECK ((expires_at > created_at) IS TRUE),
  CONSTRAINT call_attempt_sessions_state_check CHECK (
    (dispatch_state IN (
      'authorized',
      'dispatching',
      'accepted',
      'unknown',
      'superseded',
      'expired',
      'technical_failure',
      'evidence_bound'
    )) IS TRUE
  ),
  CONSTRAINT call_attempt_sessions_sid_check CHECK (
    (
      (provider_call_sid IS NULL AND provider_accepted_at IS NULL)
      OR (
        provider_call_sid IS NOT NULL
        AND provider IS NOT NULL
        AND provider_account_sid IS NOT NULL
        AND dispatch_state IN ('accepted', 'unknown', 'technical_failure', 'evidence_bound')
      )
    ) IS TRUE
  )
);

CREATE UNIQUE INDEX call_attempt_sessions_provider_sid_uidx
  ON call_attempt_sessions (provider, provider_account_sid, provider_call_sid)
  WHERE provider_call_sid IS NOT NULL;

CREATE INDEX call_attempt_sessions_episode_idx
  ON call_attempt_sessions (assignment_episode_id, created_at DESC);

CREATE TABLE telephony_provider_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id),
  provider text NOT NULL,
  provider_account_sid text NOT NULL,
  provider_call_sid text NOT NULL,
  event_fingerprint text NOT NULL,
  received_at timestamptz NOT NULL,
  payload jsonb NOT NULL,
  authenticated boolean NOT NULL DEFAULT false,
  session_id uuid REFERENCES call_attempt_sessions(id),
  CONSTRAINT telephony_provider_events_payload_check CHECK (
    (octet_length(payload::text) <= 65536) IS TRUE
  ),
  UNIQUE (provider, provider_account_sid, provider_call_sid, event_fingerprint)
);

CREATE INDEX telephony_provider_events_sid_idx
  ON telephony_provider_events (provider, provider_account_sid, provider_call_sid, received_at);

CREATE TABLE verified_contact_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL UNIQUE REFERENCES call_attempt_sessions(id),
  assignment_episode_id uuid NOT NULL REFERENCES lead_assignment_escalations(assignment_episode_id),
  org_id uuid NOT NULL REFERENCES organizations(id),
  lead_id uuid NOT NULL REFERENCES leads(id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL,
  provider text NOT NULL,
  provider_account_sid text NOT NULL,
  provider_call_sid text NOT NULL,
  customer_leg_status text NOT NULL,
  normalized_outcome text NOT NULL,
  evidence_source text NOT NULL,
  contact_receipt_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL,
  CONSTRAINT verified_contact_evidence_outcome_check CHECK (
    (normalized_outcome IN ('answered', 'no_answer', 'busy')) IS TRUE
  ),
  CONSTRAINT verified_contact_evidence_source_check CHECK (
    (evidence_source = 'authenticated_provider_retrieval') IS TRUE
  ),
  CONSTRAINT verified_contact_evidence_leg_check CHECK (
    (
      (normalized_outcome = 'answered' AND customer_leg_status = 'completed')
      OR (normalized_outcome = 'no_answer' AND customer_leg_status = 'no-answer')
      OR (normalized_outcome = 'busy' AND customer_leg_status = 'busy')
    ) IS TRUE
  ),
  UNIQUE (provider, provider_account_sid, provider_call_sid)
);

ALTER TABLE lead_assignment_escalations
  ADD CONSTRAINT lead_assignment_escalations_evidence_fk
  FOREIGN KEY (verified_contact_evidence_id)
  REFERENCES verified_contact_evidence(id);
```

`answered` in this check means the customer leg status was `completed`. The application still refuses to insert that row unless sandbox-confirmed human-answer rules from `28` pass. Machine, not-sure, canceled, failed, and null have no outcome value, so they cannot be inserted.

The initial schedule is not inserted by this migration. An administrator may later save `Asia/Kolkata`, working days `{0,2,3,4,5,6}`, `10:00`, and `19:00`, with `enabled` false.

## Drizzle sketch

```ts
export const escalationSchedules = pgTable("escalation_schedules", {
  orgId: uuid("org_id").primaryKey().references(() => organizations.id),
  timezone: text("timezone").notNull(),
  workingDays: smallint("working_days").array().notNull(),
  opensAt: time("opens_at").notNull(),
  closesAt: time("closes_at").notNull(),
  version: integer("version").notNull().default(1),
  enabled: boolean("enabled").notNull().default(false),
  activatedAt: timestamp("activated_at", { withTimezone: true }),
  disabledAt: timestamp("disabled_at", { withTimezone: true }),
  updatedBy: uuid("updated_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
});

export const leadAssignmentEscalations = pgTable("lead_assignment_escalations", {
  assignmentEpisodeId: uuid("assignment_episode_id").primaryKey(),
  orgId: uuid("org_id").notNull().references(() => organizations.id),
  leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "restrict" }),
  assigneeId: uuid("assignee_id").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
  scheduleVersion: integer("schedule_version").notNull(),
  scheduleSnapshot: jsonb("schedule_snapshot").notNull(),
  verifiedContactEvidenceId: uuid("verified_contact_evidence_id"),
  contactReceiptAt: timestamp("contact_receipt_at", { withTimezone: true }),
  contactProcessedAt: timestamp("contact_processed_at", { withTimezone: true }),
  contactClassification: text("contact_classification"),
  escalatedAt: timestamp("escalated_at", { withTimezone: true }),
  escalationManagerId: uuid("escalation_manager_id"),
  missingManager: boolean("missing_manager").notNull().default(false),
  missingManagerAt: timestamp("missing_manager_at", { withTimezone: true }),
  notificationId: uuid("notification_id").references(() => notifications.id, { onDelete: "set null" }),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  resolutionReason: text("resolution_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const callAttemptSessions = pgTable("call_attempt_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id),
  leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "restrict" }),
  actorId: uuid("actor_id").notNull(),
  assignmentEpisodeId: uuid("assignment_episode_id")
    .notNull()
    .references(() => leadAssignmentEscalations.assignmentEpisodeId),
  destinationE164: text("destination_e164").notNull(),
  agentE164: text("agent_e164").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  dispatchState: text("dispatch_state").notNull(),
  provider: text("provider"),
  providerAccountSid: text("provider_account_sid"),
  providerCallSid: text("provider_call_sid"),
  customerLegId: text("customer_leg_id"),
  dispatchClaimedAt: timestamp("dispatch_claimed_at", { withTimezone: true }),
  providerAcceptedAt: timestamp("provider_accepted_at", { withTimezone: true }),
  unknownAt: timestamp("unknown_at", { withTimezone: true }),
  supersededAt: timestamp("superseded_at", { withTimezone: true }),
  failedAt: timestamp("failed_at", { withTimezone: true }),
});

export const telephonyProviderEvents = pgTable("telephony_provider_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id),
  provider: text("provider").notNull(),
  providerAccountSid: text("provider_account_sid").notNull(),
  providerCallSid: text("provider_call_sid").notNull(),
  eventFingerprint: text("event_fingerprint").notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
  payload: jsonb("payload").notNull(),
  authenticated: boolean("authenticated").notNull().default(false),
  sessionId: uuid("session_id").references(() => callAttemptSessions.id),
});

export const verifiedContactEvidence = pgTable("verified_contact_evidence", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: uuid("session_id").notNull().unique().references(() => callAttemptSessions.id),
  assignmentEpisodeId: uuid("assignment_episode_id")
    .notNull()
    .references(() => leadAssignmentEscalations.assignmentEpisodeId),
  orgId: uuid("org_id").notNull().references(() => organizations.id),
  leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "restrict" }),
  actorId: uuid("actor_id").notNull(),
  provider: text("provider").notNull(),
  providerAccountSid: text("provider_account_sid").notNull(),
  providerCallSid: text("provider_call_sid").notNull(),
  customerLegStatus: text("customer_leg_status").notNull(),
  normalizedOutcome: text("normalized_outcome").notNull(),
  evidenceSource: text("evidence_source").notNull(),
  contactReceiptAt: timestamp("contact_receipt_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});
```

Checks, partial unique indexes, and the evidence foreign key are applied from the SQL. Do not generate a snapshot in this phase. Before any operational row exists, the new tables can be dropped in reverse dependency order. After rows exist, fix forward. Do not delete inbox rows, evidence, escalation rows, or notifications.
