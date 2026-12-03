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

## ADR-005 — Jobs dual path (pending hardening)

**Status:** Accepted current behaviour; **hardening deferred** past Phase 1A  
**Decision:** Meta continuity always; BullMQ when Redis present with overlapping in-process critical jobs; else full in-process timers.  
**Follow-up:** Scheduler single-source design (backlog P0-2) — not implemented in 1A.

## ADR-006 — CRM vs marketplace separation

**Status:** Accepted  
**Decision:** This repository does not integrate the property marketplace. Keep boundaries explicit.

## ADR-007 — Destructive DB operations fail-closed

**Status:** Accepted (Phase 1A final)  
**Decision:** Wipe/destructive seed only against designated disposable DB names on loopback/compose hosts, with `ALLOW_DESTRUCTIVE_ON_DATABASE` exact match, live `current_database()` verification, and wipe confirmations. Cloud/staging/`NODE_ENV=production` are never overridable. Execution-boundary guards live in wipe/seed (CLI preflight is additional).
