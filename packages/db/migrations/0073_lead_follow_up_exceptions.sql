ALTER TABLE "leads" ADD COLUMN "assignment_episode_id" uuid;

CREATE TABLE "lead_follow_up_exceptions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" uuid NOT NULL,
  "lead_id" uuid NOT NULL,
  "assignment_episode_id" uuid NOT NULL,
  "created_by" uuid NOT NULL,
  "assigned_to_at_creation" uuid NOT NULL,
  "reason" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "resolved_at" timestamp with time zone,
  "resolution_actor" text,
  "resolved_by" uuid,
  "resolution_reason" text,
  CONSTRAINT "lead_follow_up_exceptions_org_id_organizations_id_fk"
    FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id")
    ON DELETE no action ON UPDATE no action,
  CONSTRAINT "lead_follow_up_exceptions_lead_id_leads_id_fk"
    FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id")
    ON DELETE no action ON UPDATE no action,
  CONSTRAINT "lead_follow_up_exceptions_reason_check"
    CHECK (
      (
        char_length("reason") BETWEEN 1 AND 1000
        AND "reason" = btrim(
          "reason",
          chr(32) || chr(9) || chr(10) || chr(13) || chr(12) || chr(11)
        )
        AND "reason" ~ '[^[:space:]]'
      ) IS TRUE
    ),
  CONSTRAINT "lead_follow_up_exceptions_duration_check"
    CHECK (
      (
        extract(epoch FROM ("expires_at" - "created_at")) >= 3600
        AND extract(epoch FROM ("expires_at" - "created_at")) <= 604800
        AND mod(extract(epoch FROM ("expires_at" - "created_at")), 3600) = 0
      ) IS TRUE
    ),
  CONSTRAINT "lead_follow_up_exceptions_resolution_check"
    CHECK (
      (
        (
          "resolved_at" IS NULL
          AND "resolution_actor" IS NULL
          AND "resolved_by" IS NULL
          AND "resolution_reason" IS NULL
        )
        OR (
          "resolved_at" IS NOT NULL
          AND "resolution_actor" IS NOT NULL
          AND "resolution_reason" IS NOT NULL
          AND "created_at" IS NOT NULL
          AND "expires_at" IS NOT NULL
          AND "resolved_at" >= "created_at"
          AND "resolution_actor" IN ('user', 'system')
          AND "resolution_reason" IN (
            'reassigned',
            'follow_up_scheduled',
            'site_visit_scheduled',
            'expired',
            'status_changed',
            'lead_archived'
          )
          AND (
            ("resolution_actor" = 'user' AND "resolved_by" IS NOT NULL)
            OR ("resolution_actor" = 'system' AND "resolved_by" IS NULL)
          )
          AND (
            "resolution_reason" IS DISTINCT FROM 'expired'
            OR "resolved_at" >= "expires_at"
          )
        )
      ) IS TRUE
    )
);

CREATE INDEX "lead_follow_up_exceptions_lead_created_idx"
  ON "lead_follow_up_exceptions" USING btree ("lead_id", "created_at" DESC, "id" DESC);

CREATE UNIQUE INDEX "lead_follow_up_exceptions_one_unresolved_uidx"
  ON "lead_follow_up_exceptions" USING btree ("lead_id")
  WHERE "resolved_at" IS NULL;
