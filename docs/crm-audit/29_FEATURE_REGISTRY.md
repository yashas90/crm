# 29 — Traceable Feature Registry (Phase 0.1)

Every feature has a stable ID. Status is code-evidence unless noted.  
**Runtime product verification in Phase 0.1:** none (no app servers started; no live integrations).

Status codes:

- `IMPL` — Implemented in code (runtime unverified)
- `PARTIAL` — Partial / thin / incomplete product surface
- `MISSING` — Not implemented
- `STUB` — Disabled or stub only
- `BASELINE_OK` — Verified by isolated engineering commands this phase (not product E2E)

---

## AUTH / Access

| ID | Feature | Status | Evidence |
|----|---------|--------|----------|
| AUTH-001 | Password login + JWT (`jose`) | IMPL | `apps/api` auth routes |
| AUTH-002 | Refresh sessions + HttpOnly web cookies | IMPL | refresh service + web `credentials:include` |
| AUTH-003 | Mobile Bearer + SecureStore | IMPL | mobile auth client |
| AUTH-004 | Role gate admin/manager/agent | IMPL | `users_role_check` |
| AUTH-005 | Permission catalog (112 strings) | IMPL | `@propninja/types` permissions |
| AUTH-006 | Custom `user_roles` RBAC UI depth | PARTIAL | table exists; primary auth is `users.role` |
| AUTH-007 | Self-registration | STUB | public register messaging |
| AUTH-008 | Demo auth bypass | PARTIAL | `ALLOW_DEMO_AUTH` flag; docs/CLAUDE drift vs login path |
| AUTH-009 | 2FA | MISSING | — |
| AUTH-010 | Web middleware session cookie gate | PARTIAL | omits `/locations*`, `/calling-data` |

## LEAD

| ID | Feature | Status | Evidence |
|----|---------|--------|----------|
| LEAD-001 | Lead list / filter / search | IMPL | web + API |
| LEAD-002 | Lead detail / update | IMPL | |
| LEAD-003 | Manual create | IMPL | |
| LEAD-004 | Bulk CSV import | IMPL | import batches |
| LEAD-005 | Export | IMPL | export route |
| LEAD-006 | Duplicate phone detection | IMPL | `phone_key` / resolve helpers |
| LEAD-007 | Assignment / bulk / reshuffle | IMPL | |
| LEAD-008 | Round-robin assignment rules | IMPL | rules + state tables |
| LEAD-009 | Lead scoring job | IMPL | job + settings |
| LEAD-010 | Soft delete + purge jobs | IMPL | |
| LEAD-011 | Meta Ads ingest | IMPL | webhook + continuity job |
| LEAD-012 | Google Ads ingest | IMPL | poll job + env |
| LEAD-013 | Portal website ingest | IMPL | portal integration route |
| LEAD-014 | Source / funnel reporting inputs | IMPL | reports |
| LEAD-015 | NA / age-out pool jobs | IMPL | jobs |

## CALL

| ID | Feature | Status | Evidence |
|----|---------|--------|----------|
| CALL-001 | CRM call log API | IMPL | `/api/calls` |
| CALL-002 | Mobile native dialer + auto log | IMPL | mobile dial pad |
| CALL-003 | Device CallLog sync | IMPL | `agent_call_logs` |
| CALL-004 | Calling report (CRM+data+lead-matched device) | IMPL | combined stats (prior fix @ HEAD) |
| CALL-005 | Calling-data contact pool | IMPL | admin + agent routes |
| CALL-006 | Zero-duration reclassify | IMPL | startup job |
| CALL-007 | Call recording playback | MISSING | |
| CALL-008 | Exotel / cloud telephony | MISSING | |
| CALL-009 | AI transcription | MISSING | |

## VISIT

| ID | Feature | Status | Evidence |
|----|---------|--------|----------|
| VISIT-001 | Site visit CRUD | IMPL | |
| VISIT-002 | Public visit token flow | IMPL | public routes + `/sitevisit` |
| VISIT-003 | GPS check-in zones | IMPL | |
| VISIT-004 | Visit reminders job | IMPL | |

## SALE / Comp

| ID | Feature | Status | Evidence |
|----|---------|--------|----------|
| SALE-001 | Pipeline kanban | IMPL | |
| SALE-002 | Project units book/reserve | IMPL | |
| SALE-003 | Bookings | IMPL | |
| SALE-004 | TCF / transaction closures | IMPL | |
| SALE-005 | Incentives | IMPL | |
| SALE-006 | Appraisals | IMPL | |
| SALE-007 | Approvals workflow | IMPL | |
| SALE-008 | Leaderboard | IMPL | |
| SALE-009 | Builder payout automation | MISSING | |

## PROJECT

| ID | Feature | Status | Evidence |
|----|---------|--------|----------|
| PROJ-001 | Project CRUD / wizard | IMPL | |
| PROJ-002 | Units inventory | IMPL | |
| PROJ-003 | Gallery / documents upload | IMPL | R2 paths |
| PROJ-004 | Project compare | IMPL | |
| PROJ-005 | First-class payment plans | PARTIAL | JSON/fields only |

## COMM

| ID | Feature | Status | Evidence |
|----|---------|--------|----------|
| COMM-001 | WhatsApp templates + send | IMPL | |
| COMM-002 | WhatsApp Blaster | IMPL | routes + job |
| COMM-003 | SMS (Twilio) | IMPL | |
| COMM-004 | Email (Resend) | IMPL | |
| COMM-005 | Message templates | IMPL | |
| COMM-006 | WATI / Gupshup | MISSING | |
| COMM-007 | Google Calendar sync | IMPL | |

## TRACK

| ID | Feature | Status | Evidence |
|----|---------|--------|----------|
| TRACK-001 | Agent GPS heartbeat ingest | IMPL | locations API |
| TRACK-002 | Tracking health / alerts UI | IMPL | web pages |
| TRACK-003 | Tracking purge / health jobs | IMPL | |
| TRACK-004 | Device registration | IMPL | `agent_devices` |

## REPORT

| ID | Feature | Status | Evidence |
|----|---------|--------|----------|
| REPORT-001 | Calling report | IMPL | |
| REPORT-002 | Sources report | IMPL | |
| REPORT-003 | Funnel report | IMPL | |
| REPORT-004 | Team / performance | IMPL | |
| REPORT-005 | Analytics dashboard | IMPL | |
| REPORT-006 | Report email job | IMPL | |
| REPORT-007 | Ad CPL/CPA finance completeness | PARTIAL | |

## ADMIN

| ID | Feature | Status | Evidence |
|----|---------|--------|----------|
| ADMIN-001 | User CRUD | IMPL | |
| ADMIN-002 | Audit logs | IMPL | |
| ADMIN-003 | Settings (assignment, targets, stages, security, meta, WA, tracking) | IMPL | |
| ADMIN-004 | Notifications | IMPL | |
| ADMIN-005 | Tasks + SLA | IMPL | |
| ADMIN-006 | Documents library + shares | IMPL | |
| ADMIN-007 | Security monitoring / IP block | IMPL | middleware |

## HRMS

| ID | Feature | Status | Evidence |
|----|---------|--------|----------|
| HRMS-001 | Full HRMS (leave, biometric, payslip, eSSL) | MISSING | |
| HRMS-002 | Salary history (comp-adjacent) | IMPL | table + flows |

## PLATFORM / ENG

| ID | Feature | Status | Evidence |
|----|---------|--------|----------|
| PLAT-001 | Health endpoint | IMPL | `/health` |
| PLAT-002 | Dual job runners (BullMQ + in-process) | IMPL | `startBackgroundJobs` |
| PLAT-003 | Single-tenant org constant | IMPL | |
| PLAT-004 | Marketplace property platform link | MISSING | out of scope |
| PLAT-005 | Isolated unit tests (sample) | BASELINE_OK | 39 API + 68 types + 4 UI |
| PLAT-006 | API/Web TypeScript `--noEmit` | BASELINE_OK | pass |
| PLAT-007 | Mobile TypeScript `--noEmit` | PARTIAL | fails on tests/fixtures |
| PLAT-008 | Repo Biome lint clean | PARTIAL | db CRLF failures |

---

## Registry counts

| Status | Count |
|--------|------:|
| IMPL | 72 |
| PARTIAL | 8 |
| MISSING | 10 |
| STUB | 1 |
| BASELINE_OK | 2 (engineering, not product) |

IDs above are the **source of truth** going forward; Phase 0 matrix IDs (`L1`, `C1`, …) map into this registry (e.g. L1→LEAD-001, C2→REPORT-001/CALL-004).

## Phase 1C runtime addendum

The status column above is still the Phase 0.1 code-evidence label. Later notes override it:

| ID | Phase 1C runtime | Evidence |
|----|------------------|----------|
| AUTH-010 | Code fix is in Phase 1B (`/locations*`, `/calling-data`). HTTP matrix was recorded earlier on this branch and was **not** re-run in the final pass | `dashboard-paths` + `phase-1c/04` |
| PLAT-002 | Lock domain **verified** on a disposable database. Exactly-once external side effects **not** verified | `advisoryLock.integration.test.ts`, `phase-1c/05` |
| PLAT-008 | `pnpm lint` **exit 0** with warnings. Not a CRLF renormalize | Phase 1C lint log |

No other registry row was promoted to runtime-verified in the final pass. Earlier HTTP smoke on this branch is recorded in `docs/crm-development/phase-1c/04_RUNTIME_WORKFLOW_TEST_MATRIX.md` and was not repeated.
