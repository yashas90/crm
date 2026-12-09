# Phase 9 — Finance, incentives, and Gold Sheet

Classification: PHASE 9 — ALL BUSINESS POLICIES APPROVED — FINAL MIGRATION READY FOR TECHNICAL APPROVAL.

Branch: `phase-9-finance-incentives-gold-sheet`. Baseline: `fa5a932c467ea827b85ee35d250468b4710b1c22`.

Database: `propninja_phase9_test` on 127.0.0.1:5434 as `propninja_test_runner`. Migrations through 0077 only. Migration 0078 is not applied.

## Approved policies

D-P9-FIN-14 mixed allocation, D-P9-FIN-15 delayed collection quarter, D-P9-FIN-16 shared installments, D-P9-FIN-17 adjustment history, D-P9-FIN-18 calendar-day proration, D-P9-FIN-19 mentor payout, D-P9-APP-07 full collection, D-P9-APP-08 opening designation, D-P9-APP-09 hike and effective date, D-P9-APP-10 booking owner, D-P9-APP-11 one approval per quarter, D-FIN-01 commission recognition, and D-FIN-03 CRM boundary. Earlier D-P9-FIN-01 through D-P9-FIN-13 and D-P9-APP-01 through D-P9-APP-06 stay in force. Automatic refund recovery is not approved.

## Completed

- One threshold for mixed revenue. Base and excess are split by revenue share in integer paise. Convertible revenue uses the base slab.
- Mentor bonus is included once in the payable amount, with 80% cash and 20% ESOP. It is not part of the ordinary slab.
- Collection timing keeps the earning month and names the collection quarter.
- Installment allocation uses beneficiary shares, rejects duplicates, and rejects totals above eligible net revenue.
- Adjustment planning does not rewrite history or deduct salary. The write path is not active because 0078 is not applied.
- Proration uses calendar days and stays pending when the days do not cover the month.
- Appraisal units require the booking owner, a raised invoice, and full collection. Opening designation is required. The live service does not guess it, so current rows stay pending. The recommended effective date is the first day of the next month. Salary is not modified.
- A booking cancellation still does not reverse finance. The sales booking guard does not mention closures or incentives.

## Examples

Monthly gross 100,000. NE threshold 500,000.

- At or below 500,000: 0.
- 600,000 regular: 25,000 base + 15,000 excess = 40,000. Cash 32,000. ESOP 8,000.
- 600,000 convertible: 30,000.
- Mixed 600,000 regular and 100,000 convertible: 26,428.56 base-rate portion + 25,714.28 excess = 52,142.84.
- N3 threshold 300,000. At 400,000: 4,500 base + 5,000 excess = 9,500.
- N1 mentor on a 100,000 member at 600,001 collected team revenue: 2,500, cash 2,000, ESOP 500. Ordinary slab stays 0.
- March salary 100,000 for 10 days and 130,000 for 21 days: 120,322.58.
- Appraisal approved on 2026-03-15 is effective 2026-04-01. Payroll is unchanged.

## Clients

Web incentive, team, appraisal, and admin approval pages describe the approved rules. Mobile home still states that a booking is not an appraisal sale and that approval does not change salary. The browser was not started in this pass.

## Migration 0078

Not applied and not journaled. Forward file `docs/crm-development/phase-9/0078_commission_collections.sql`. SHA-256 `f0f4879e88232caf5f54847648d06e5919b82c032164210b2ccc146b86ab740d`. Rollback file `0078_commission_collections_rollback.sql`. Proposed journal entry, not written: idx 78, tag `0078_commission_collections`, when `1780632546766`.

Drizzle tables in `packages/db/src/schema/phase9Finance.ts`: `commissionCollections`, `financialAdjustments`, `employeeFinancePeriods`, `teamMembershipPeriods`. Triggers stay in SQL.

Source of truth: `transaction_closures.net_revenue` is eligible commission excluding GST. `transaction_closure_shares` are the beneficiary split. Installment rows, once applied, are the collection ledger and are not added to legacy `invoice_status`. No historical collections are copied. `incentive_approvals` remain the calculation snapshot. `sales_bookings` remain confirmed-booking achievement only.

## Tests

See the delivery note for the commands run in this pass. Physical Android, Windows standalone EPERM, and the browser pass were not run.
