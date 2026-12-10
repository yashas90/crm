# Approved Business Decisions

Phase 3 management rulings are included. Open operational details are listed and are not approved.

## Confirmed

| ID | Rule | Source |
|----|------|--------|
| — | Phone identity is last-10 / `phone_key` | `BUSINESS_INVARIANTS.md` |
| D-LEAD-04 | Assignment stays the existing round-robin and assignment rules | Phase 3 management ruling |
| D-LEAD-01 | `lead_status` is authoritative. `pipeline_stage` stays a separate field | Phase 3 management ruling |
| D-LEAD-03 | Duplicate phones stay a 409 rejection. Records are not merged | Phase 3 management ruling |
| D-CALL-02 | Calling reports stay lead-matched talk-time | ADR-004 |
| D-COMP-01 | TCF, incentive, and appraisal formulas stay in API services | Invariant, reconfirmed |
| D-COMM-03 | WhatsApp stays on the existing Meta integration. No new provider | Phase 3 management ruling |
| D-AI-02 | Suggestions and drafts require a person. No autonomous material business action | Phase 3 management ruling |
| — | Site-visit public token and GPS check-in stay API-owned | Invariant |
| — | Roles remain `admin`, `manager`, and `agent` | Invariant |
| — | Single tenant via `SINGLE_TENANT_ORG_ID` | ADR-002 |
| — | Web auth is HttpOnly cookie. Mobile auth is Bearer in SecureStore | ADR-003 |
| — | `SCHEDULER_MODE` plus exclusive job locks | ADR-005 |
| — | Marketplace stays out of this repository | ADR-006 |
| — | Destructive DB operations fail closed on disposable names only | ADR-007 |
| — | Lead notes contract is `POST /api/leads/:id/notes` | Phase 2.1 |

## Approved for a later module, not built in Phase 3

| Topic | Ruling | Not decided |
|-------|--------|-------------|
| Sales targets | Daily and monthly executive targets may be configured. Storage and editing are in the Phase 4A candidate. These targets are not incentive thresholds | Phase 4A SQL is not applied |
| Site visits | Confirmation stays manual | D-SALE-01 credit rules |
| Sales attribution | Existing rules stay | — |
| Commission | Recognition follows the developer agreement and an authorized closure. Property sale value is not revenue. D-FIN-01 is approved. D-FIN-03 keeps statutory books outside the CRM | Missing agreement or closure terms stay pending recognition |
| Design | Premium, light and dark, reusable system, responsive web and native mobile | Applying it outside a lead batch |
| Roadmap exclusions | No production deploy from this work, no marketplace, no standalone HRMS or payroll, no Exotel in the current roadmap | D-CALL-05 and D-HR-01 as permanent choices |

## Phase 3B local acceptance

On 2026-12-08 management conditionally accepted Phase 3B for local development at `f9b4c65c2c50e0b6db280627f692dcf7c5ce33ab`.

Accepted: `qualified` and `negotiation` next-action enforcement; whole-hour exceptions from 1 to 168, default 48; `leads.assignment_episode_id`; migration 0073 on the isolated test database only. Production cutover is not accepted. The earlier sentence in the follow-up row that says persistence is not implemented is historical and is superseded for the isolated baseline only.

D-LEAD-08 contact eligibility is now D-3C-02. Management approved successful and genuine unsuccessful outbound attempts, and excluded manual, incoming, technical, and previous-episode events. The phase-3 proposal list is still not the approval. No current `call_records` writer meets D-3C-02. See `phase-3c/18_CONTACT_EVENT_PROVENANCE_AND_EPISODE_BINDING.md`.

D-3C-01 through D-3C-15 are approved in `phase-3c/52_FINAL_APPROVED_PERSONAL_SIM_DECISIONS.md`. D-3C-14 is strict SLA. D-3C-15 retains previous-episode evidence as ineligible. The corrected schema is not applied. The escalation is not built.

## Partially approved

| ID | Approved | Still required before build |
|----|----------|-----------------------------|
| D-LEAD-08 | Existing first-contact SLA stays. A future batch may escalate after 30 configured working minutes, stop on a verified contact attempt, notify the manager inside the CRM, start a new timer on reassignment, and must not reassign automatically | Which stored events count as a verified contact attempt. No schema is approved |
| Follow-ups | Covered statuses are `qualified` and `negotiation`. Enforce a future follow-up, an eligible visit, or a temporary exception on create, on entry, on a move between the two statuses, and on follow-up completion. Duration is a whole number of elapsed hours from 1 to 168, default 48, with server timestamps. Reason mandatory. No manager approval and no new role. Reassignment, a scheduled follow-up, an eligible visit, leaving either status, and soft delete close the current exception. A move between the two statuses does not. Closed rows do not reopen. Expiry is exclusive. No expiry job and no customer message. Existing gaps stay review-only. A dedicated exception table and `leads.assignment_episode_id` are approved in principle. History-less reassignment rotates that UUID and does not add assignment history | The SQL in `phase-3b/15_FINAL_SCHEMA_APPROVAL_CANDIDATE.md` is not approved to run. Persistence is not implemented. The shipped code still covers only `qualified` |

## Still not approved

D-LEAD-05, D-LEAD-07, D-CALL-04, D-CALL-05, D-MKT-01, D-MKT-02, D-COMM-01, D-COMM-02, D-SALE-01, D-SALE-03, D-SALE-04, D-HR-01, D-HR-02, D-ROLE-01, D-AUTH-01, D-PLAT-01, D-PLAT-02.

Phase 2 `D-FIN-01` and `D-FIN-03` are approved below. Their identifiers are unchanged. The 2026-12-08 incentive and appraisal policy uses `D-P9-FIN-*` and `D-P9-APP-*`.

The earlier recommendation to suggest a merge on duplicate phones (D-LEAD-03 option B) is superseded. The earlier recommendation of a 15-minute hot-lead SLA (D-LEAD-08) is not approved.

## Incentive and Gold Sheet appraisal

Approved on 2026-12-08. Recorded only. The financial engine is not authorized. Phase 9 must not overwrite historical calculations. Operational targets in the Phase 4A candidate stay independent of these thresholds. The INR 500000 recognized-revenue target is not an eligibility threshold.

| ID | Approved rule |
|----|----------------|
| D-P9-FIN-01 | Eligibility multipliers use monthly gross salary |
| D-P9-FIN-02 | NE, N0, and N1: threshold is 5 times own monthly gross. Base slab 5%. Above-target slab 15% |
| D-P9-FIN-03 | N2 team: threshold is 4 times combined eligible team gross, including the N2 leader. Base 3%. Above-target 7% |
| D-P9-FIN-04 | N3 team: threshold is 3 times combined eligible team gross, including the N3 leader. Base 1.5%. Above-target 5% |
| D-P9-FIN-05 | Incentive exists only when achieved net revenue is strictly above the threshold. Base incentive is threshold times base slab. Excess incentive is the amount above the threshold times the above-target slab. Total is base plus excess. At or below the threshold, incentive is zero |
| D-P9-FIN-06 | Net revenue is developer commission excluding GST, before internal expenses. It is not property sale value or estimated lead value. Do not deduct operating expenses, employee incentives, or marketing. Existing sales attribution and approved commission recognition stay |
| D-P9-FIN-07 | N1 keeps an individual incentive and a mentoring bonus. The bonus is 10% of eligible team members' earned base-slab incentives, and only when that team reaches 6 times combined eligible team gross, excluding the N1 salary. It is not calculated on total team revenue or on above-target incentives |
| D-P9-FIN-08 | 80% cash and 20% ESOP entitlement, tracked separately. The CRM does not issue equity or shares |
| D-P9-FIN-09 | Calculate monthly. Disburse quarterly. Quarters are JFM, AMJ, JAS, and OND |
| D-P9-FIN-10 | Release follows actual invoice collections and can be proportionate. Full collection is not required for a proportionate release. Reconcile at invoice level. Do not release twice for the same collection event. Keep earned, collection-eligible, pending collection, approved, and disbursed amounts distinct |
| D-P9-FIN-11 | Convertible deals use the applicable base slab and keep their eligibility requirements. Mixed allocation is D-P9-FIN-14 |
| D-P9-FIN-12 | A leader's individual self-business incentive applies only to cases shared with nobody. Do not duplicate individual and team credit beyond this rule |
| D-P9-FIN-13 | NE, N0, N1, N2, and N3 classify incentive team size. A grade does not grant an application role or permission |
| D-P9-APP-01 | Appraisal periods are calendar quarters |
| D-P9-APP-02 | A qualifying quarter can earn a 10% hike. There is no rule that limits an employee to one hike a year |
| D-P9-APP-03 | Only that employee's own eligible closures count. Team closures do not qualify the employee |
| D-P9-APP-04 | Every designation below qualifies for 10% when its own minimum is met. Senior Sales Manager, N1, 7 units. Sales Manager, N1, 6. Associate Sales Manager, N1, 6. Senior Investment Manager, N0, 6. Investment Manager, N0, 5. Associate Investment Manager, N0, 5. Senior Portfolio Manager, N0, 5. Portfolio Manager, N0, 5. Associate Portfolio Manager, N0, 5. Senior, standard, and Associate Real Estate Consultant, 5 each. No grade is assigned to the consultant titles |
| D-P9-APP-05 | Appraisal needs invoice generation and payment collection. The collection rule is now D-P9-APP-07 |
| D-P9-APP-06 | The CRM records eligibility, recommendations, and authorized approvals. It does not change payroll and it is not an HRMS |

No automatic bank payment, ESOP issue, or salary revision. Monetary work uses exact decimal or the existing currency representation. Policy versions, salary references, attribution, and inputs stay historical. A retroactive policy change needs its own authorization.

Approved on 2026-12-09. These identifiers do not replace D-P9-FIN-01 through D-P9-FIN-13 or D-P9-APP-01 through D-P9-APP-06.

| ID | Approved rule |
|----|----------------|
| D-P9-FIN-14 | One combined threshold. Split the retroactive base and the excess in proportion to regular and convertible net revenue. Regular excess uses the excess slab. Convertible revenue uses the base slab |
| D-P9-FIN-15 | The earning month stays the closure month. Collection-eligible incentive is released in the calendar quarter of the collection. Do not move the revenue into the collection month |
| D-P9-FIN-16 | Collection installments follow the closure's beneficiary shares. Shares must reconcile to the collected amount. Rounding is deterministic. The cumulative total cannot exceed eligible net revenue. A repeated installment key releases nothing |
| D-P9-FIN-17 | Refunds and clawbacks are adjustment rows with a source, amount, reason, actor, time, and approval status. They do not deduct salary and do not rewrite payout history. Automatic recovery is not approved |
| D-P9-FIN-18 | Salary and team membership use effective dates and calendar-day proration. N2 and N3 include the leader. The N1 mentor threshold excludes N1 salary. Missing history stays unpaid |
| D-P9-FIN-19 | The mentor bonus is payable. It uses the approved 10% base-slab formula, proportional collection, quarterly disbursement, and the 80/20 cash and ESOP split. It is not added again as ordinary incentive |
| D-P9-APP-07 | An appraisal unit requires a raised invoice and full collection of attributable commission. One unit per eligible sale |
| D-P9-APP-08 | The designation at the start of the calendar quarter sets the target. A change applies next quarter |
| D-P9-APP-09 | The recommendation is 10% of monthly gross, effective the first day of the month after approval. Payroll is not changed |
| D-P9-APP-10 | Credit the immutable booking owner only. Do not split the unit across beneficiaries or use the current lead owner or the booking creator |
| D-P9-APP-11 | One appraisal approval per employee and quarter. A later quarter can qualify again |
| D-FIN-01 | Recognize commission from the developer agreement and the authorized closure. Track sale value, recognized commission, net revenue excluding GST, invoice amount, invoice GST, collected commission, outstanding commission, and adjustments separately. Do not recognize the same commission again from the invoice or the collection. Missing terms stay pending |
| D-FIN-03 | The CRM keeps operational revenue, commissions, invoices, collections, incentives, approvals, disbursement records, ESOP records, and Gold Sheet appraisals. Statutory accounting, tax, payroll, bank transfers, and ESOP issuance stay outside the CRM |

Automatic recovery of a refund against future pay is still not approved. Migration 0078 is not applied.

## Phase 5 reduced developer and project scope

Management cancelled the comprehensive project-management expansion. Phase 5 keeps developer name and project name on the existing `projects` table. One developer name can appear on many projects. Create and edit stay limited to admin and manager. Sales executives can view the permitted list. Active and inactive stay the existing availability flag.

The simple create form sends the existing residential project type because that column is required and has no database default. Status stays the existing default, `new`, until someone changes it in the retained project details. No developer profile, contact book, phase, tower, inventory, pricing, payment plan, offer, document, comparison, or analytics work is part of this phase. Existing project rows, ids, lead links, visits, bookings, and commission agreements stay in place. Renaming a developer does not merge two existing names.

## Release authorization — 10 Dec 2026

Management approved these release-preparation decisions. They do not authorize production deployment, employee uninstallation, or APK distribution.

| ID | Approved decision |
|----|-------------------|
| D-REL-01 | The first CRM Android release uses managed direct APK distribution. This is the application-signing identity for `com.propninja.crm`. It is not a Play upload key and not a Play app-signing key. Direct distribution does not grant `READ_CALL_LOG`; that permission stays a runtime grant |
| D-REL-02 | Provisional Android versionName `1.0.32`, versionCode `33`. It stays provisional until every employee install is inventoried. It must remain greater than every inventoried install. `MIN_MOBILE_APP_VERSION` stays `1.0.31` |
| D-REL-03 | An employee with unresolved pending offline operations or unsent call evidence must not uninstall. Synchronization and server reconciliation come before any reinstall |
| D-REL-04 | Web, API, and Android move in one maintenance window. Mixed operation of the installed debug client and the candidate API is not approved |
| D-REL-05 | The existing production R2 configuration stays. The separate read-only backup credential is not a replacement for it |

## Phase 7 booking attribution

Approved on 2026-12-09. The SQL file is not approved to run.

| ID | Approved rule |
|----|----------------|
| D-P7-01 | The sales owner is the lead assignee at the authorized booking commit. That identity is immutable. An unassigned lead must be assigned by an authorized user before the booking can be confirmed. Reassignment and employee deletion do not change the stored owner. The user id has no foreign key, and the owner name is stored with it |
| D-P7-02 | Cancellation removes the booking from confirmed achievement in its original booking month. The booking row stays. Cancellation does not reverse TCF, incentive, or collected-revenue records |
