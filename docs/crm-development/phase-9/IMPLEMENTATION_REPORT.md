# Phase 9 — Finance, incentives, and Gold Sheet

Classification: PHASE 9 — FINAL FINANCIAL INTEGRITY VERIFIED — EXACT MIGRATION READY FOR APPROVAL.

Branch: `phase-9-finance-incentives-gold-sheet`. Continuation from `ab0fa9904015c7399d67cc4fa3764ac28003c2c4`.

Database: `propninja_phase9_test` on 127.0.0.1:5434 as `propninja_test_runner`. Migrations through 0077 only. Migration 0078 is not applied and not journaled.

## Approved policies

D-P9-FIN-14 mixed allocation, D-P9-FIN-15 delayed collection quarter, D-P9-FIN-16 shared installments, D-P9-FIN-17 adjustment history, D-P9-FIN-18 calendar-day proration, D-P9-FIN-19 mentor payout, D-P9-APP-07 full collection, D-P9-APP-08 opening designation, D-P9-APP-09 hike and effective date, D-P9-APP-10 booking owner, D-P9-APP-11 one approval per quarter, D-FIN-01 commission recognition, and D-FIN-03 CRM boundary. Earlier D-P9-FIN-01 through D-P9-FIN-13 and D-P9-APP-01 through D-P9-APP-06 stay in force. Automatic refund recovery is not approved.

## Corrected calculation

Monthly gross 100,000. NE/N0/N1 threshold 500,000. One combined rational is rounded half-up to paise. The base-rate portion is the residual complement of the excess, so the parts add to the total. Cash is 80% of the total, rounded half-up, and ESOP is the remainder.

- At or below 500,000: 0.
- 600,000 regular: 40,000. Cash 32,000. ESOP 8,000.
- 600,000 convertible: 30,000.
- Mixed 600,000 regular and 100,000 convertible: 26,428.57 base-rate portion + 25,714.29 regular excess = 52,142.86. Cash 41,714.29. ESOP 10,428.57.
- N3 threshold 300,000. At 400,000: 9,500.
- N1 mentor on a 100,000 member at 600,001 collected team revenue: 2,500, cash 2,000, ESOP 500.
- March salary 100,000 for 10 days and 130,000 for 21 days: 120,322.58.
- Appraisal approved on 2026-03-15 is effective 2026-04-01. Payroll is unchanged.

NaN, infinity, and non-finite amounts are rejected in the calculation and by numeric checks that exclude `'NaN'::numeric`.

## Source of truth and historical collections

`transaction_closures.net_revenue` is eligible commission excluding GST. `transaction_closure_shares` are the historical beneficiary split. `commission_collections` is the installment ledger once a row exists. `incentive_approvals` and `incentive_disbursements` remain the earning, approval, and payout snapshots. `sales_bookings` remain confirmed-booking achievement only.

A closure with `invoice_status = collected` and no installment rows is historically fully collected. The installment identity and amount were not copied. New collection inserts on that closure are rejected until `collection_reconciled_at` is set, and that timestamp can be set only when an approved `financial_adjustments` row references the closure. After any installment exists, collected amount is the installment sum. Identical idempotency keys return the original installment. A different payload returns 409. Unauthorized callers receive no amounts.

Lock order for a collection insert: `transaction_closures` `FOR UPDATE`, then `users` `FOR UPDATE`, then the existing installment for the idempotency key. After collection or payout history exists, net revenue, organization, status, invoice status, and beneficiary shares cannot change. Corrections are new adjustment rows. Recalculation does not rewrite an approved snapshot.

`financial_adjustments` inserts only as `pending_approval`. Approval or rejection records `decided_by` and `decided_at`. Finalized rows cannot reopen. Identity, amount, reason, actor, and timestamp are immutable. Adjustments do not deduct salary, reverse payouts, or offset future incentives.

`employee_finance_periods` and `team_membership_periods` use half-open ranges: `effective_from` inclusive, `effective_to` exclusive, null end means open. Historical salary inputs are immutable. Employee deletion does not cascade-delete salary history. Self-membership is rejected. Overlapping memberships for the same employee are rejected so salary is not counted twice. The leader's salary is included in the N2/N3 threshold without a self-membership row. Missing history stays pending and is not inferred from the current profile.

## Schema reused

Existing unique keys: `incentive_approvals (user_id, month_key)`, `incentive_disbursements (user_id, quarter_key)`, `appraisal_approvals (user_id, quarter_key)`. Approved amounts and disbursed amounts are frozen by trigger. A disbursement cannot exceed the approved eligible total, and cash plus ESOP must equal the earned amount. Identical disbursement retries return the original row. A conflicting total returns 409. Gold Sheet opening designation is read from `employee_finance_periods` when that table exists. `appraisal_sale_credits` adds one row per booking and must match the booking owner. `salary_applied` records the recommendation and does not write `incentive_profiles`.

`collection_reconciled_at` is added by the SQL candidate only. It is not on the live Drizzle `transaction_closures` model until 0078 is applied.

## Migration 0078

Not applied to `propninja_phase9_test` and not journaled. Migrations 0000–0077 were not modified.

- Forward: `docs/crm-development/phase-9/0078_commission_collections.sql`
- SHA-256: `6d4565c07234a7c60e91509f970423e7f8f5adf08487417b078de9b9e13f5eb9`
- Rollback: `docs/crm-development/phase-9/0078_commission_collections_rollback.sql`
- Drizzle: `packages/db/src/schema/phase9Finance.ts`
- Proposed journal entry, not written: idx 78, tag `0078_commission_collections`, when `1780632546766`

Rollback runs in one transaction, locks migration tracking and the affected tables, requires that hash and timestamp, refuses a later migration, refuses when any new financial row or reconciliation timestamp exists, and deletes only the matching tracking row. After operational history exists, the path is fix-forward.

## Tests

Disposable database `propninja_phase9_mig_test` only. It was migrated through 0077, used for the candidate, and dropped. `propninja_phase9_test` stayed at 0077 (`commission_collections` absent, journal max `created_at` 1780632546765).

`phase9Integrity.pg.test.ts`: 7 passed. Covered migration atomicity, empty rollback, nonempty rollback refusal, later-migration refusal, concurrent overcollection, duplicate and conflicting installments, legacy paid closure protection, cross-organization rejection, closure and share freeze after collection, invalid adjustment source, identity mutation, unauthorized transitions, salary overlap, concurrent salary inserts, membership overlap, historical mutation, NaN, duplicate incentive release, concurrent disbursement, duplicate appraisal approval, and Gold Sheet salary staying unchanged after `salary_applied`.

`phase9Finance.pg.test.ts`: 3 passed on the unmigrated phase 9 database. `incentiveMath.test.ts`: 17 passed, including 52,142.86. `appraisalMath.test.ts`: 8 passed. API and db `tsc --noEmit` passed. Mobile `HomeScreen.targets.test.tsx`: 3 passed.

## Browser and mobile

Isolated API on port 3012 and web on port 3010, against `propninja_phase9_test`.

- Admin My Incentive showed band N3, monthly basic ₹1,00,000, eligibility ₹3,00,000, and earned, collection-eligible, pending, cash, and ESOP at ₹0.
- Admin team listed the three synthetic users with no salary column. Admin approvals showed pending, approved, and disbursed totals at ₹0, cash and ESOP labels, and the statement that appraisal approval does not change salary. Admin appraisal showed current basics and a recommended basic equal to the current basic.
- Manager team was read-only, hid salaries, and had no Approvals navigation. Manager appraisal showed the manager's own ₹80,000, the agent's salary as —, and "Pending — opening designation is not on record". Direct `/approvals` said only an admin can approve.
- Agent My Incentive showed only ₹45,000. Agent appraisal showed the pending opening designation, pending hike, and recommended basic ₹45,000. Direct `/approvals` was refused. Direct team view said the agent cannot perform the action and showed no salary figures.
- Slab labels display 7% and 1.5%, not a repeating binary fraction.
- Mobile home component tests still cover the booking-is-not-an-appraisal state.

## Remaining blockers

- RB-01 physical Android and RB-02 Windows standalone symlink EPERM remain.
- 0078 is not applied and not journaled. Applying it without backfilling effective-dated salary and opening designation leaves those periods pending.
- Automatic refund recovery against future incentives is not approved.
- No production or staging access, push, merge, or deployment was performed.
