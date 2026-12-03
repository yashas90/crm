# 17 — Feature Priority Backlog

Scoring axes: sales, revenue, productivity, visibility, CX, security, ops risk, complexity, dependencies, data readiness.

## P0 — Critical defects / blockers

| Item | Why | Deps |
|------|-----|------|
| Lead notes contract (D1) — confirm path `POST /api/leads/:id/notes` + test | Trust in timeline | None |
| Lead status DTO clarity (D2) | Agent confusion | D-LEAD-01 |
| Authorize CI for standalone build (KI-10) | Release engineering | D-PLAT-02 |
| Durable outbox approval before WA automation scale | Dup notify risk | D-PLAT-01 |

## P1 — High-value operational

| Item | Strategy |
|------|----------|
| Lead SLA + escalation + follow-up queue | IMPROVE |
| Duplicate merge suggestions | IMPROVE |
| Integration health dashboard (Meta/Google/Portal/WA) | IMPROVE |
| Marketing cost → CPL/CPQL | IMPROVE REPORT-007 |
| Site visit confirmation + WA templates | IMPROVE |
| Booking lifecycle UX clarity | IMPROVE |
| Exotel discovery spike (hybrid) | NEW / INVESTIGATE |
| Contact pool / calling UX polish | IMPROVE |
| CEO Command Centre v1 (aggregate existing APIs) | NEW/CONSOLIDATE |

## P2 — Important enhancements

| Item |
|------|
| First-class payment plans; developer/commission metadata |
| Shared WA inbox; template consolidation |
| Finance ops tracker (agreements, receivables) — not full accounting |
| Recording playback after Exotel |
| HRMS attendance export path (if D-HR-01 = B) |
| AI scoring explainability (rules first) |

## P3 — Optional

| Item |
|------|
| 2FA; full generative coaching; biometric deep integrate; GraphQL; custom RBAC depth |

## Quick wins (low complexity / high clarity)

1. Document + contract-test lead notes path; fix smoke client.
2. Clarify status vs stage labels in UI copy (no formula change).
3. Integration health read-only dashboard from existing error/sync tables.
4. CEO KPI strip reusing `/api/reports` + `/api/dashboard`.
5. Feature registry runtime status cleanup from Phase 1C matrix.

## Avoid

Building HRMS/Exotel/AI/marketplace because competitors have them; changing talk-time or incentive formulas for cosmetics.
