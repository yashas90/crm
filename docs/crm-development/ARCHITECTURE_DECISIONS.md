# Architecture Decisions

Record of durable decisions. Prefer amending this file over rediscovering tribal knowledge.

## ADR-001 — Retain existing stack

**Status:** Accepted (management, Phase 0.1)  
**Decision:** Keep pnpm/Turbo, TypeScript, Hono, Next.js 15, Expo 53, PostgreSQL, Drizzle, optional Redis/BullMQ, Railway/Vercel/EAS.  
**Do not** propose full rewrite without substantial evidence.

## ADR-002 — Single-tenant org constant

**Status:** Accepted  
**Decision:** Runtime org is `SINGLE_TENANT_ORG_ID` even though schema is multi-org shaped.  
**Consequence:** Portal/webhook org scoping remains a future multi-tenant concern.

## ADR-003 — Dual web/mobile auth contracts

**Status:** Accepted  
**Decision:** Web HttpOnly cookie session; mobile Bearer + SecureStore.  
**Note:** Phase 0 “JWT in localStorage” finding is **obsolete** (Phase 0.1).

## ADR-004 — Calling report lead-only talk time

**Status:** Accepted  
**Decision:** Reports merge CRM call records + calling-data + **lead-matched** device logs; exclude personal/non-lead dialer.  
**Code:** combined call stats / loadCombinedCallEvents (HEAD includes prior talk-time fixes).

## ADR-005 — Deterministic scheduler ownership + exclusive job execution

**Status:** Accepted (Phase 1B; supersedes the Phase 1A "dual path" note)  
**Decision:** `SCHEDULER_MODE` (`auto` | `bullmq` | `legacy` | `disabled`) resolves one owner per overlapping job (`apps/api/src/lib/schedulerMode.ts`). BullMQ ownership no longer starts overlapping in-process timers; `bullmq` without Redis fails closed (disabled). Meta lead continuity stays independent of Redis unless `disabled`. Boot-time Google Ads / follow-up notification / report email jobs are also gated by `SCHEDULER_MODE !== disabled`.  
**Locking:** Scheduled jobs run through `runExclusiveJob` (`jobExecutionLock.ts`): Redis `SET NX EX` with ownership-verified release, Postgres advisory-lock fallback; skipped (not run unlocked) when the lock is held.  
**Follow-up:** Durable outbox / queue-level idempotency deferred (Phase 1C proposal). Do not redesign the dual runners further without approval.

## ADR-006 — CRM vs marketplace separation

**Status:** Accepted  
**Decision:** This repository does not integrate the property marketplace. Keep boundaries explicit.

## ADR-007 — Destructive DB operations fail-closed

**Status:** Accepted (Phase 1A final)  
**Decision:** Wipe/destructive seed only against designated disposable DB names on loopback/compose hosts, with `ALLOW_DESTRUCTIVE_ON_DATABASE` exact match, live `current_database()` verification, and wipe confirmations. Cloud/staging/`NODE_ENV=production` are never overridable. Execution-boundary guards live in wipe/seed (CLI preflight is additional).

## ADR-011 — Personal SIM calling, not accepted as verification

**Status:** Proposed. The dialer path matches the existing `tel:` integration. Escalation use is not accepted.  
**Decision:** Not accepted as a way to resolve the 30-minute timer. Executives call from their own SIMs. A server session binds the assignment episode. An Android outgoing call-log row is Level 2 device evidence. It is not telecom proof. The timer stays fail-closed until management approves Mode B in `phase-3c/44_DEVICE_EVIDENCE_TRUST_MODEL.md`. Exotel is not the primary path.

## ADR-010 — Hybrid verified calling, not accepted

**Status:** Proposed. Waiting on provider capability verification.  
**Decision:** Not accepted. D-3C-08 keeps `call_records` as operational history and adds a separate evidence path. The provisional tables are in `phase-3c/30_REVISED_EXACT_SCHEMA_APPROVAL_CANDIDATE.md`. Verified receipt is the first authenticated qualifying read. A lost Call SID is not recovered from a From/To search. The verification protocol is `phase-3c/35_PROVIDER_VERIFICATION_PROTOCOL.md`. No account is connected. Do not apply the SQL until that protocol has been authorized, executed, and the migration is approved separately.

## ADR-009 — Assignment escalation, not accepted

**Status:** Proposed. Blocked on contact provenance.  
**Decision:** Not accepted. The 30-working-minute timer is a separate mechanism from `sla_breached_at`. The candidate tables are in `phase-3c/19_EXACT_SCHEMA_APPROVAL_CANDIDATE.md`. `POST /api/calls/log` cannot prove a genuine outbound attempt, so the candidate keeps `call_attempt_sessions.verified_at` null. Do not implement until that blocker is closed and the SQL is separately approved.

## ADR-008 — Operational assignment episode

**Status:** Accepted for local development (Phase 3B, baseline `f9b4c65c2c50e0b6db280627f692dcf7c5ce33ab`)  
**Decision:** `leads.assignment_episode_id` is the operational assignment identity. Explicit assignment always allocates a new UUID. An unchanged-owner patch keeps it. History-less reassignment rotates it and does not write `lead_assignments`. Unassigned leads store null. Follow-up exceptions copy the UUID. They do not foreign-key it. Production cutover still requires draining old ownership writers before migration 0073 and the episode-aware API are activated together. Historical episode UUIDs are not backfilled.
