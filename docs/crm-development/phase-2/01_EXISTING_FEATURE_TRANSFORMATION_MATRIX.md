# 01 — Existing Feature Transform Matrix

Canonical IDs: `docs/crm-audit/29_FEATURE_REGISTRY.md`.  
Runtime: Phase 1C matrix `phase-1c/04_RUNTIME_WORKFLOW_TEST_MATRIX.md` where noted.  
Strategies: **KEEP** | **IMPROVE** | **REPLACE** | **CONSOLIDATE** | **REMOVE — SUBJECT TO APPROVAL** | **NEW FEATURE** | **INVESTIGATE**

Web = dashboard availability; Mobile = Expo screen; DB = schema support. Runtime: `RV` = runtime verified 1C, `RU` = runtime unverified (code IMPL), `VB` = verified broken/partial observation, `MISSING`.

## AUTH / Access

| ID | Existing | Web | Mobile | API | DB | Runtime | Strategy | Proposed future | Mgmt decision | Phase |
|----|----------|-----|--------|-----|-----|---------|----------|-----------------|---------------|-------|
| AUTH-001 | Password + JWT | Y | Y | Y | Y | RV | KEEP | — | — | — |
| AUTH-002 | HttpOnly refresh cookies | Y | — | Y | Y | RU | KEEP | Harden session UX | — | Eng |
| AUTH-003 | Mobile Bearer SecureStore | — | Y | Y | Y | RU | KEEP | — | — | — |
| AUTH-004 | admin/manager/agent | Y | Y | Y | Y | RV | KEEP | Persona UX on top | Expand roles? | D-ROLE-01 |
| AUTH-005 | 112 permissions | Y | partial | Y | — | RU | IMPROVE | Map new modules | — | P2+ |
| AUTH-006 | Custom user_roles | thin | thin | Y | Y | RU | INVESTIGATE | Full RBAC vs 3 roles | D-ROLE-02 | Later |
| AUTH-007 | Self-registration stub | stub | — | stub | — | — | REMOVE — SUBJECT TO APPROVAL | Or enable intentionally | D-AUTH-01 | — |
| AUTH-008 | Demo auth flag | — | — | Y | — | RU | IMPROVE | Docs/ops hygiene | — | Eng |
| AUTH-009 | 2FA | N | N | N | N | MISSING | NEW FEATURE | Optional TOTP | D-AUTH-02 | P3 |
| AUTH-010 | Middleware path gate | Y | — | — | — | RV (1B+1C) | KEEP | Expand as routes grow | — | — |

## LEAD

| ID | Existing | Web | Mobile | API | DB | Runtime | Strategy | Proposed future | Mgmt decision | Phase |
|----|----------|-----|--------|-----|-----|---------|----------|-----------------|---------------|-------|
| LEAD-001 | List/filter/search | Y | Y | Y | Y | RV | IMPROVE | Saved views, SLA badges | — | P1 |
| LEAD-002 | Detail/update | Y | Y | Y | Y | PARTIAL (status DTO) | IMPROVE | Clarify status vs stage; fix client contracts | D-LEAD-01 | P0 |
| LEAD-003 | Manual create | Y | Y | Y | Y | RV | KEEP | Qualification fields UX | — | — |
| LEAD-004 | CSV import | Y | N | Y | Y | RU | IMPROVE | Validation UX, recycle rules | D-LEAD-02 | P1 |
| LEAD-005 | Export | Y | N | Y | Y | RU | KEEP | Permission audit | — | — |
| LEAD-006 | Phone dedupe | Y | Y | Y | Y | RV | IMPROVE | Merge UI, multi-phone | D-LEAD-03 | P1 |
| LEAD-007 | Assign/bulk/reshuffle | Y | Y | Y | Y | RU | IMPROVE | Workload-aware assign | D-LEAD-04 | P1 |
| LEAD-008 | Round-robin rules | Y | settings | Y | Y | RU | KEEP/IMPROVE | Do not parallel allocators | D-LEAD-04 | P1 |
| LEAD-009 | Scoring job | settings | N | Y | Y | RU | IMPROVE | Intent scoring + explainability | D-LEAD-05 | P2 |
| LEAD-010 | Soft delete/purge | Y | N | Y | Y | RU | KEEP | Retention policy clarity | D-LEAD-06 | — |
| LEAD-011 | Meta ingest | Y | N | Y | Y | RU | IMPROVE | Health dashboard, outbox | — | P1 |
| LEAD-012 | Google Ads ingest | Y | N | Y | Y | RU | IMPROVE | Same as Meta | — | P1 |
| LEAD-013 | Portal ingest | Y | N | Y | Y | RU | IMPROVE | Signature always-on | KI-11 | P1 |
| LEAD-014 | Source/funnel inputs | Y | N | Y | Y | RU | IMPROVE | Full MKT attribution | — | P1 |
| LEAD-015 | NA/age-out jobs | — | — | Y | Y | RU | IMPROVE | Recycling policy | D-LEAD-07 | P1 |
| — | Lead notes `POST /:id/notes` | Y | Y | Y | Y | VB (smoke 404; correct path exists) | INVESTIGATE | Confirm smoke path vs product; timeline completeness | — | P0 |
| — | Intent scoring / SLA escalate | partial scoring | N | partial | partial | RU | NEW FEATURE | Priority queue | D-LEAD-05/08 | P2 |

## CALL

| ID | Existing | Web | Mobile | API | DB | Runtime | Strategy | Proposed future | Mgmt decision | Phase |
|----|----------|-----|--------|-----|-----|---------|----------|-----------------|---------------|-------|
| CALL-001 | CRM call log API | Y | Y | Y | Y | RU | KEEP | Disposition taxonomy | D-CALL-01 | — |
| CALL-002 | Native dialer + auto log | — | Y | Y | Y | RU | KEEP | Preserve until Exotel | — | — |
| CALL-003 | Device CallLog sync | — | Y | Y | Y | RU | IMPROVE | OEM variance (KI-04) | — | P1 |
| CALL-004 | Combined calling report | Y | partial | Y | Y | RV (read) | KEEP | Do not change formulas without approval | D-CALL-02 | — |
| CALL-005 | Contact pool | Y | Y | Y | Y | RV (overview) | IMPROVE | Workload limits UX | D-CALL-03 | P1 |
| CALL-006 | Zero-duration reclassify | — | — | job | Y | RU | KEEP | — | — | — |
| CALL-007 | Recording playback | N | N | N | N | MISSING | NEW FEATURE | Needs Exotel/storage | D-CALL-04 | P2 |
| CALL-008 | Exotel / cloud telephony | N | N | N | N | MISSING | NEW FEATURE | Provider-verified architecture | D-CALL-05 | P1–P2 |
| CALL-009 | AI transcription | N | N | N | N | MISSING | NEW FEATURE | After recordings + privacy | D-AI-01 | P3 |

## VISIT

| ID | Existing | Web | Mobile | API | DB | Runtime | Strategy | Proposed future | Mgmt decision | Phase |
|----|----------|-----|--------|-----|-----|---------|----------|-----------------|---------------|-------|
| VISIT-001 | Site visit CRUD | Y | Y | Y | Y | RV (list) | IMPROVE | Full lifecycle UX | D-VISIT-01 | P1 |
| VISIT-002 | Public token flow | public page | — | Y | Y | RU | IMPROVE | WA confirmations | — | P1 |
| VISIT-003 | GPS check-in zones | Y | Y | Y | Y | RU | KEEP | No new attendance rules without approval | D-VISIT-02 | — |
| VISIT-004 | Visit reminders job | — | — | Y | Y | RU | IMPROVE | Outbox for notify | — | P1 |
| — | Visit→booking attribution evidence | partial | partial | partial | units | RU | NEW FEATURE | First-visit evidence | D-SALE-01 | P1 |

## SALE / Comp

| ID | Existing | Web | Mobile | API | DB | Runtime | Strategy | Proposed future | Mgmt decision | Phase |
|----|----------|-----|--------|-----|-----|---------|----------|-----------------|---------------|-------|
| SALE-001 | Pipeline kanban | Y | Y | Y | Y | RU | IMPROVE | Align status/stage | D-LEAD-01 | P1 |
| SALE-002 | Units book/reserve | Y | Y | Y | Y | RU | IMPROVE | Clash management | D-SALE-02 | P1 |
| SALE-003 | Bookings (via units + docs) | Y | Y | Y | Y | RU | IMPROVE | Explicit booking lifecycle entity clarity | D-SALE-03 | P1 |
| SALE-004 | TCF / closures | Y | N | Y | Y | RU | KEEP | Formula frozen | D-COMP-01 | — |
| SALE-005 | Incentives | Y | N | Y | Y | RU | KEEP | Formula frozen | D-COMP-01 | — |
| SALE-006 | Appraisals | Y | N | Y | Y | RU | KEEP | — | — | — |
| SALE-007 | Approvals | Y | N | Y | Y | RU | IMPROVE | Booking/commission gates | D-SALE-04 | P1 |
| SALE-008 | Leaderboard | Y | Y | Y | Y | RU | KEEP | — | — | — |
| SALE-009 | Builder payout automation | N | N | N | N | MISSING | NEW FEATURE | Finance module | D-FIN-01 | P2 |

## PROJECT

| ID | Existing | Web | Mobile | API | DB | Runtime | Strategy | Proposed future | Mgmt decision | Phase |
|----|----------|-----|--------|-----|-----|---------|----------|-----------------|---------------|-------|
| PROJ-001 | Project CRUD | Y | Y | Y | Y | RV (list) | IMPROVE | Launch/phases/RERA | D-PROJ-01 | P1 |
| PROJ-002 | Units inventory | Y | Y | Y | Y | RU | IMPROVE | Availability sync | — | P1 |
| PROJ-003 | Gallery/docs R2 | Y | Y | Y | Y | RU | KEEP | Brochure share flows | — | — |
| PROJ-004 | Compare | Y | N | Y | Y | RU | KEEP | — | — | — |
| PROJ-005 | Payment plans | partial | N | partial | JSON | RU | IMPROVE | First-class plans | D-PROJ-02 | P2 |
| — | Developer directory / CP agreements | thin | N | thin | projects | RU | NEW FEATURE | Commission slabs | D-FIN-02 | P2 |

## COMM

| ID | Existing | Web | Mobile | API | DB | Runtime | Strategy | Proposed future | Mgmt decision | Phase |
|----|----------|-----|--------|-----|-----|---------|----------|-----------------|---------------|-------|
| COMM-001 | WA templates + send | Y | Y | Y | Y | RU | IMPROVE | Shared inbox, consent | D-COMM-01 | P1 |
| COMM-002 | WA Blaster | Y | Y | Y | Y | RU | IMPROVE | Outbox + compliance | D-COMM-02 | P1 |
| COMM-003 | SMS Twilio | Y | N | Y | Y | RU | KEEP | — | — | — |
| COMM-004 | Email Resend | Y | N | Y | Y | RU | IMPROVE | Outbox | — | P1 |
| COMM-005 | Message templates | Y | N | Y | Y | RU | CONSOLIDATE | Unify with WA templates UX | — | P2 |
| COMM-006 | WATI/Gupshup | N | N | N | N | MISSING | INVESTIGATE | BSP vs Meta Cloud API | D-COMM-03 | P2 |
| COMM-007 | Google Calendar | Y | N | Y | Y | RU | IMPROVE | Visit scheduling | — | P1 |

## TRACK

| ID | Existing | Web | Mobile | API | DB | Runtime | Strategy | Proposed future | Mgmt decision | Phase |
|----|----------|-----|--------|-----|-----|---------|----------|-----------------|---------------|-------|
| TRACK-001 | GPS heartbeat | Y | Y | Y | Y | RV (authz) | KEEP | Retention frozen | D-TRACK-01 | — |
| TRACK-002 | Health/alerts UI | Y | Y | Y | Y | RU | IMPROVE | Manager dashboards | — | P2 |
| TRACK-003 | Purge/health jobs | — | — | Y | Y | RU | KEEP | — | — | — |
| TRACK-004 | Device registration | — | Y | Y | Y | RU | KEEP | — | — | — |

## REPORT

| ID | Existing | Web | Mobile | API | DB | Runtime | Strategy | Proposed future | Mgmt decision | Phase |
|----|----------|-----|--------|-----|-----|---------|----------|-----------------|---------------|-------|
| REPORT-001 | Calling report | Y | partial | Y | Y | RV | KEEP | Single source of truth | — | — |
| REPORT-002 | Sources | Y | N | Y | Y | RU | IMPROVE | CPL/CPQL | D-MKT-01 | P1 |
| REPORT-003 | Funnel | Y | N | Y | Y | RU | IMPROVE | — | — | P1 |
| REPORT-004 | Team/performance | Y | Y | Y | Y | RU | IMPROVE | Targets linkage | D-PERF-01 | P1 |
| REPORT-005 | Analytics | Y | N | Y | Y | RU | CONSOLIDATE | Into CEO centre later | — | P2 |
| REPORT-006 | Report email job | — | — | Y | Y | RU | IMPROVE | Outbox | — | P1 |
| REPORT-007 | Ad CPL/CPA | partial | N | partial | partial | RU | IMPROVE | Cost ingest | D-MKT-01 | P1 |

## ADMIN

| ID | Feature | Strategy | Notes |
|----|---------|----------|-------|
| ADMIN-001 | User CRUD | KEEP/IMPROVE | Foundation for HRMS reuse |
| ADMIN-002 | Audit logs | KEEP | Expand coverage for finance/HR |
| ADMIN-003 | Settings suite | IMPROVE | Integration health hub |
| ADMIN-004 | Notifications | IMPROVE | Preferential channels |
| ADMIN-005 | Tasks + SLA | IMPROVE | Lead response SLA |
| ADMIN-006 | Documents | KEEP | Booking docs |
| ADMIN-007 | Security monitoring | KEEP | — |

## HRMS / PLATFORM

| ID | Strategy | Notes |
|----|----------|-------|
| HRMS-001 | NEW FEATURE (module) | Full HRMS proposed; reusable users/teams/tracking/TCF/salary_history |
| HRMS-002 | KEEP | Salary history adjacent to payroll |
| PLAT-001–003 | KEEP | Health, scheduler, single-tenant |
| PLAT-004 Marketplace | KEEP as MISSING / out of scope | Do not build |
| PLAT-005–008 | IMPROVE (eng) | Carry Phase 1C blockers |
| — Durable outbox | NEW FEATURE (eng) | Awaiting schema approval |
| — CEO Command Centre | NEW FEATURE | Aggregates existing reports |
| — AI Intelligence | NEW FEATURE | After data/privacy readiness |
| — Finance & commissions | NEW FEATURE | Distinct from statutory accounting |

## Strategy rollup

| Strategy | Intent |
|----------|--------|
| KEEP | Core that works; protect invariants |
| IMPROVE | Highest volume of CRM 2.0 value |
| CONSOLIDATE | Templates UX; analytics → CEO centre |
| REPLACE | None recommended wholesale in Phase 2 |
| REMOVE — SUBJECT TO APPROVAL | AUTH-007 stub only candidate today |
| NEW FEATURE | Exotel, recordings, HRMS, finance, CEO, AI, outbox |
| INVESTIGATE | Notes path/DTO, RBAC depth, BSP choice, booking entity model |
