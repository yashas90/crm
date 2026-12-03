# 02 — Business Process Architecture

## Lifecycle map vs current CRM

| Stage | Business intent | Current CRM coverage | Evidence |
|-------|-----------------|----------------------|----------|
| Marketing campaign | Spend → qualified demand | Meta/Google/portal ingest; partial ad cost | LEAD-011–013, REPORT-007 PARTIAL |
| Lead generation | Capture intent | Forms, portals, CSV, WA leads | LEAD-*, COMM |
| Lead ingestion | Durable create + dedupe | Webhooks + jobs + `phone_key` | LEAD-006 RV; jobs inventory Phase 1B |
| Lead allocation | Fair / rule-based ownership | Assignment rules + round-robin | LEAD-007/008; invariant |
| Sales calling | Connect & qualify | Mobile dialer, CRM logs, contact pool, combined reports | CALL-001–006; ADR-004 |
| Qualification | Needs, budget, location | Lead fields + pipeline stages | LEAD-002, SALE-001 |
| Project recommendation | Match inventory | Projects/units/compare/docs | PROJ-* |
| Follow-up | Persist engagement | Tasks, SLA, notes, reminders | ADMIN-005, VISIT-004 |
| Site visit | Physical conversion step | CRUD, public token, GPS zones | VISIT-* |
| Booking | Unit reserve/book | `project_units` status + booking docs | SALE-002/003 |
| Sales attribution | Credit employee/team | TCF shares, incentives, approvals | SALE-004–007 |
| Builder commission | CP revenue | **Mostly missing automation** | SALE-009 MISSING |
| Revenue collection | Receivables | **Not a finance system today** | NEW |
| Employee incentive | Variable pay | Incentive profiles/disbursements | SALE-005 |
| Employee payroll | Statutory pay | salary_history only; no full payroll | HRMS-001 MISSING |
| Profitability | P&L view | Fragmented reports | CEO module proposed |
| Management intelligence | Decisions | Analytics/reports/leaderboard | REPORT-*; CEO proposed |

## Confirmed company rules (do not invent alternatives)

From `BUSINESS_INVARIANTS.md` / audit `06_BUSINESS_RULES.md`:

1. Phone identity via last-10 / `phone_key`.
2. Assignment via existing rules / round-robin — no shadow allocators.
3. Calling metrics: lead-related talk only; `MIN_TALK_SECONDS` answered threshold.
4. Pipeline/status schema checks remain authoritative.
5. Site visit public token + GPS check-in API-owned.
6. TCF / incentive / appraisal formulas API-owned.
7. Tracking hours/retention settings-driven.
8. Three DB roles only.
9. Single-tenant org constant.
10. Integrations are real side effects — fail-closed in tooling.

## Proposed future rules (not confirmed)

- Workload-balanced allocation, intent scoring thresholds, lead response SLA escalations.
- Exotel as primary telephony with recording retention/consent policy.
- Commission recognition timing (booking vs registration vs disbursement).
- Full attendance/leave/payroll policies (HRMS).
- AI-assisted outbound without human approval — **default reject until approved**.

## Unknowns → management (summary)

See `19_MANAGEMENT_QUESTIONNAIRE.md` and `16_BUSINESS_DECISION_REGISTER.md`. Critical unknowns: ownership after reassignment, duplicate merge policy, booking attribution, commission eligibility, whether CRM becomes system of record for payroll vs integrates with payroll vendor, biometric source of truth (eSSL).

## System context (retain)

```
[Meta/Google/Portal] → API ingest → PostgreSQL
[Mobile dialer / future Exotel] → call logs → combined reports
[Web Next] ↔ API (cookie) ; [Expo] ↔ API (Bearer)
[WhatsApp/SMS/Email/Push] ← jobs (locks; outbox deferred)
[Redis optional] → BullMQ when SCHEDULER_MODE allows
```

Marketplace remains **external / non-integrated**.
