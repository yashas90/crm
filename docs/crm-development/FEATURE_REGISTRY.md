# Feature Registry (pointer)

**Canonical feature IDs and statuses:** [`docs/crm-audit/29_FEATURE_REGISTRY.md`](../crm-audit/29_FEATURE_REGISTRY.md)

Do not fork a second full matrix here. When implementing a phase:

1. Reference the feature ID (e.g. `CALL-004`, `AUTH-002`).
2. Update status notes in the audit registry **or** append a phase note below.

## Phase 3 notes

| ID | Note |
|----|------|
| LEAD-006 | Duplicate create still returns 409 `LEAD_DUPLICATE_PHONE`. `details.existingLeadId` is added only when `canViewLead` is true. No merge. |
| LEAD-001 | List, filters, counts, and detail stay on the existing routes. Summary metrics use the existing tab counts. |
| LEAD site visits | A failed visit list is an error with retry, not an empty list. Signed-in web cookies are not counted on the anonymous IP limit. |
| D-LEAD-08 | Existing first-contact SLA is unchanged. The 30-minute escalation is still Phase 3C and is not built. |
| Follow-ups | Phase 3B is conditionally accepted for local development at `f9b4c65c2c50e0b6db280627f692dcf7c5ce33ab`. Evidence: `phase-3b/25_PHASE_3B_FINAL_VERIFICATION_REPORT.md`. Production blockers stay open. |
| D-LEAD-08 | Existing first-contact SLA stays. D-3C-08 leaves `call_records` unverified. Personal SIM is the primary calling design (`phase-3c/41_PERSONAL_SIM_CALLING_ARCHITECTURE.md`). The Exotel protocol is historical. Not built. |
| CALL-002 | Native `tel:` dialer and auto-log remain. `classifyNativeTalk(null)` currently stores `no_answer`. The personal-SIM design forbids that for new evidence. Not changed in this documentation pass. |
| CALL-003 | Device call-log bulk sync uploads rows that are not limited to CRM numbers. The personal-SIM privacy design forbids extending that upload. Not changed in this documentation pass. |

## Phase 2.1 notes

| ID | Note |
|----|------|
| LEAD notes | `POST /api/leads/:id/notes` is the contract. Phase 1C 404 was an unregistered path. Contract test: `leads.notes.contract.test.ts`. |
| LEAD status | API field is `leadStatus` (`leads.lead_status`). `pipeline_stage` is separate and not used by report SQL. |
| PLAT-002 | Consolidated baseline includes dedicated Postgres advisory lock nested under Redis (`9843ca3`). |

## Phase 2 notes

Product transformation planning only (no implementation). Strategies and runtime evidence mapping: `phase-2/01_EXISTING_FEATURE_TRANSFORMATION_MATRIX.md`. Do not change canonical audit statuses without runtime evidence from a later implementation phase.

## Phase 1C notes

| ID | Runtime status |
|----|----------------|
| AUTH login / locations / calling gates | **VERIFIED WORKING** (API smoke, disposable DB) |
| Lead create + phone dedupe | **VERIFIED WORKING** |
| Lead notes POST (tried paths) | **VERIFIED BROKEN** (404) — backlog D1 |
| Projects / site-visits list / reports / calls | **VERIFIED WORKING** (read paths) |
| Scheduler modes / locks | **VERIFIED WORKING** (unit + disposable two-session Postgres lock). Redis nested with that lock. Runtime schedulers not restarted this pass |
| Web standalone | **BLOCKED** locally; CI prepared |
| Monorepo lint | **VERIFIED WORKING** |

## Phase 1B notes

| ID | Note |
|----|------|
| AUTH-010 | Web session gate now includes `/locations*` and `/calling-data` via `dashboard-paths.ts` |
| PLAT-002 | Deterministic `SCHEDULER_MODE` ownership; overlapping jobs run under `runExclusiveJob` locks |
| TRACK-001 | Admin-only history/call-logs/settings/enable regression tests added |
| COMM-002 | WhatsApp blaster tick wrapped in 30s exclusive lock |
| PLAT-009 | Logger redaction + portal webhook token fingerprint logging |
| PLAT-010 | Mobile automated tests refuse production API URL regardless of override |

## Phase 1A notes

| ID | Note |
|----|------|
| PLAT-005 | Isolated unit tests exercised as part of baseline |
| PLAT-006 | API/Web TypeScript `--noEmit` kept green |
| PLAT-007 | Mobile TypeScript `--noEmit` fixed in 1A |
| PLAT-008 | `@propninja/db` Biome CRLF lint fixed in 1A |
| AUTH-002 | Confirmed HttpOnly; no auth redesign in 1A |
