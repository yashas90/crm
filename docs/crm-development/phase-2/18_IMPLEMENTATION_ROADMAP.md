# 18 — Implementation Roadmap

Relative complexity only — no calendar estimates.  
**Product planning ready ≠ production release ready.** Carry Phase 1C eng blockers.

## Phase 2 (this) — Planning

Docs only. Exit: management answers questionnaire.

## Phase 2.1 — Engineering closure (recommended before large product)

| | |
|--|--|
| Objective | Clear 1C blockers |
| Include | CI standalone verify, optional Docker PG16, outbox decision, notes/status contract tests |
| Exclude | Product features |
| DB | Outbox only if approved |
| Acceptance | Lint green; Linux standalone observed; contract tests for notes |
| Rollback | Revert workflow/schema flag |
| Deps | D-PLAT-01/02 |

## Phase 2.2 — Lead & visit operations

| | |
|--|--|
| Objective | SLA, timeline trust, visit confirmations |
| Include | P0 lead contracts; SLA; merge suggest; visit WA confirm |
| Exclude | Allocation algorithm rewrite; Exotel |
| Decisions | D-LEAD-*, D-VISIT-* |
| DB | Low additive |
| Regression | Lead/visit/auth matrices |
| Complexity | Med |

## Phase 2.3 — Marketing & CEO visibility

| | |
|--|--|
| Objective | Unit economics + command centre v1 |
| Include | Spend ingest, CPL reports, CEO aggregate UI |
| Exclude | Full finance accounting |
| Decisions | D-MKT-* |
| Complexity | Med |

## Phase 2.4 — Telephony modernization

| | |
|--|--|
| Objective | Hybrid Exotel + preserve history |
| Include | Provider spike, webhook ingest, optional recordings |
| Exclude | Formula changes; AI until recordings |
| Decisions | D-CALL-* |
| Complexity | High |
| Rollback | Feature-flag provider; native dialer remains |

## Phase 2.5 — Comms hardening & inbox

| | |
|--|--|
| Objective | Safe automation + shared inbox |
| Include | Outbox drain, consent, shared inbox MVP |
| Exclude | Autonomous AI sends |
| Deps | Outbox live |
| Complexity | High |

## Phase 2.6 — Booking & finance ops

| | |
|--|--|
| Objective | Booking clarity + CP receivables tracker |
| Include | Lifecycle UX, agreements, invoices tracker |
| Exclude | Statutory books (unless D-FIN-03) |
| Decisions | D-SALE-*, D-FIN-* |
| Complexity | High |

## Phase 2.7 — HRMS (conditional)

| | |
|--|--|
| Objective | Per D-HR-01 |
| Include | Attendance integration spike → limited payroll export |
| Exclude | Full HRMS if option B/C |
| Complexity | Very high |

## Phase 2.8 — AI (conditional)

After recordings/consent/data quality. Human-in-the-loop only.

## Cross-cutting every product phase

- No marketplace wiring.
- Preserve invariants.
- Update feature registry with runtime evidence.
- Disposable DB migrations only.
- Security/regression packs for authz and reports.
