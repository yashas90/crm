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
| 3 | Projects and Developers | `phase-2/07_DEVELOPER_PROJECT_MANAGEMENT_PRD.md` | Not started |
| 4 | Site Visit Management | `phase-2/08_SITE_VISIT_MANAGEMENT_PRD.md` | Not started |
| 5 | Bookings and Sales | `phase-2/09_BOOKING_AND_SALES_PRD.md` | Not started |
| 6 | Marketing Intelligence | `phase-2/05_MARKETING_INTELLIGENCE_PRD.md` | Not started |
| 7 | Finance and Incentives | `phase-2/11_FINANCE_AND_COMMISSION_PRD.md` plus existing TCF/incentives | Not started |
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

## Schema

New tables or migrations require a written proposal (reuse, justification, backfill, compatibility, indexes, rollback, tests) and explicit approval. Historical migrations are not edited.
