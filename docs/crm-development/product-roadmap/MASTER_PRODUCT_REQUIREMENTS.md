# Master Product Requirements

**Status:** SCOPE REGISTERED — NO MODULE IMPLEMENTATION AUTHORIZED  
**Engineering baseline:** `phase-2.1-consolidated-baseline` @ `4e6acdc`  
**Registration branch:** `docs/product-roadmap-registration`  
**Production deployment:** not authorized

Phase 0 through Phase 2.1 are accepted for controlled product development. This file registers the selected product scope. It does not approve unresolved business rules in `phase-2/16_BUSINESS_DECISION_REGISTER.md`.

## Selected modules

| # | Module | Planning source | Implementation |
|---|--------|-----------------|----------------|
| 1 | Lead Management | `phase-2/03_LEAD_MANAGEMENT_PRD.md` | Not started |
| 2 | Sales Executive Workspace | Calling + lead workspace in `phase-2/04`, `14` | Not started |
| 3 | Projects and Developers | `phase-2/07_DEVELOPER_PROJECT_MANAGEMENT_PRD.md` | Phase 5 reduced to developer name, project name, list, search, filter, and active status. Catalogue expansion is not in this phase |
| 4 | Site Visit Management | `phase-2/08_SITE_VISIT_MANAGEMENT_PRD.md` | Not started |
| 5 | Bookings and Sales | `phase-2/09_BOOKING_AND_SALES_PRD.md` | Not started |
| 6 | Marketing Intelligence | `phase-2/05_MARKETING_INTELLIGENCE_PRD.md` | Not started |
| 7 | Finance and Incentives | `APPROVED_BUSINESS_DECISIONS.md` incentive and appraisal section, then existing TCF/incentives | Policy approved. Phase 9 deferred |
| 8 | WhatsApp and Automation | `phase-2/06_COMMUNICATION_AUTOMATION_PRD.md` | Not started |
| 9 | CEO Command Centre | `phase-2/12_CEO_COMMAND_CENTRE_PRD.md` | Not started |
| 10 | AI Intelligence | `phase-2/13_AI_INTELLIGENCE_PRD.md` | Not started |
| 11 | Web and Mobile Redesign | `phase-2/14_WEB_MOBILE_PRODUCT_ARCHITECTURE.md` | Not started — incremental design system only |

## Excluded from the current roadmap

- Standalone HRMS (`phase-2/10_HRMS_AND_PAYROLL_PRD.md`)
- Payroll
- Exotel implementation (`CALL-008`)
- Public property marketplace integration (ADR-006)

## Stack to retain

TypeScript, pnpm, Turborepo, Hono, Next.js, Expo, PostgreSQL, Drizzle, Redis, BullMQ. Do not rebuild the CRM.

## Requirement classes

| Class | Meaning |
|-------|---------|
| Confirmed existing rule | In `APPROVED_BUSINESS_DECISIONS.md` and `BUSINESS_INVARIANTS.md` |
| Proposed | Phase 2 PRDs and decision register. Not buildable as policy until marked approved |
| Selected scope | The eleven modules above. Selection is not approval of every proposed capability inside them |

Feature IDs stay in `docs/crm-audit/29_FEATURE_REGISTRY.md`.

## Finance and appraisal

The 2026-12-08 incentive and Gold Sheet rules, `D-P9-FIN-01` through `D-P9-FIN-13` and `D-P9-APP-01` through `D-P9-APP-06`, are approved and are not buildable until Phase 9. Operational daily and monthly targets stay a separate system. Their recognized-revenue target does not replace a salary-linked threshold.

Phase 9 must reuse the current TCF, incentive, commission, and attribution services where they still match the approved policy, inspect the formulas already in code, and leave stored historical results unchanged. It needs effective-dated gross salary, grade and designation mapping, historical reporting lines, versioned policies, individual and N2/N3 team calculations, the N1 mentoring bonus, net-revenue reconciliation, an invoice and collection ledger, proportionate release, separate cash and ESOP entitlements, quarterly disbursement, reversal handling, Gold Sheet eligibility, recommendation history, authorized approvals, a financial audit, employee self-service, manager team performance, finance reconciliation, and CEO reporting. It does not pay banks, issue shares, revise salary, or turn a grade into a permission.

Items with no approved rule are listed in `APPROVED_BUSINESS_DECISIONS.md`. They include mixed convertible allocation, delayed collection, shared-invoice splits, clawback, mid-month salary and team changes, N1 bonus collection and ESOP treatment, the appraisal collection threshold and salary base, mid-quarter grade changes, and shared sales in appraisal counts.

## Schema

New tables or migrations require a written proposal (reuse, justification, backfill, compatibility, indexes, rollback, tests) and explicit approval. Historical migrations are not edited.
