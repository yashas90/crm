# Approved Business Decisions

Only rules that already exist in the product or were confirmed as freezes. Proposed Phase 2 options stay in `phase-2/16_BUSINESS_DECISION_REGISTER.md` with status `REQUIRES MANAGEMENT INPUT` or `PROPOSED`. None of those rows are approved by this registration.

## Confirmed

| ID | Rule | Source |
|----|------|--------|
| — | Phone identity is last-10 / `phone_key` | `BUSINESS_INVARIANTS.md` |
| — | Assignment is the existing round-robin and assignment rules. No parallel allocator | Invariant; D-LEAD-04 unanswered |
| D-CALL-02 | Calling reports stay lead-matched talk-time. Do not change `MIN_TALK_SECONDS` or the merge formula | ADR-004; Phase 2 register |
| — | `lead_status` check constraint remains the calculation field. `pipeline_stage` is separate | Phase 2.1 D2 finding. D-LEAD-01 still open for product language |
| — | Site-visit public token and GPS check-in stay API-owned | Invariant; D-VISIT-02 keep |
| D-COMP-01 | TCF, incentive, and appraisal formulas stay in API services. Do not redesign them | Invariant |
| — | Tracking hours and retention follow settings and purge jobs | Invariant |
| — | Roles remain `admin`, `manager`, `agent` | Invariant; D-ROLE-01 open |
| — | Single tenant via `SINGLE_TENANT_ORG_ID` | ADR-002 |
| — | Web auth is HttpOnly cookie. Mobile auth is Bearer in SecureStore | ADR-003 |
| — | `SCHEDULER_MODE` plus exclusive job locks. Redis and Postgres share one advisory domain | ADR-005; `9843ca3` |
| — | Marketplace stays out of this repository | ADR-006 |
| — | Destructive DB operations fail closed on disposable names only | ADR-007 |
| — | Lead notes contract is `POST /api/leads/:id/notes` | Phase 2.1 |

## Explicitly not approved

D-LEAD-01, D-LEAD-03, D-LEAD-04 (workload mode), D-LEAD-05, D-LEAD-07, D-LEAD-08, D-CALL-04, D-CALL-05, D-MKT-01, D-MKT-02, D-COMM-01, D-COMM-02, D-COMM-03, D-SALE-01, D-SALE-03, D-SALE-04, D-FIN-01, D-FIN-03, D-HR-01, D-HR-02, D-ROLE-01, D-AUTH-01, D-AI-02, D-PLAT-01, D-PLAT-02.

HRMS, payroll, and Exotel are excluded from the current roadmap regardless of those open questions.

## How a decision becomes approved

Management records the choice against the decision ID. Until that happens, implementation keeps the confirmed rule or skips the capability.
