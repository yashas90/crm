# Phase 9 — Finance, incentives, and Gold Sheet

Classification: PHASE 9 LOCAL MVP — UNRESOLVED CASES PENDING.

Branch: `phase-9-finance-incentives-gold-sheet`. Baseline: `d8024ddc221e16c44a4fc3a5364dcb8a70f0d225`.

Database: `propninja_phase9_test` on 127.0.0.1:5434 as `propninja_test_runner` (not superuser). Migrations through 0077 are applied. `commission_collections` is not created. Earlier phase databases were left in place.

## Reused

Transaction closures, shares, incentive profiles, incentive approvals, disbursements, and appraisal approvals. The existing incentive and appraisal services. Sales bookings remain the confirmed-booking source and are not company revenue.

## Completed against approved rules

- NE, N0, and N1: threshold is 5 times own monthly gross. Base slab 5% applies to the whole threshold once revenue is strictly above it. Excess slab 15% applies above the threshold.
- N2: 4 times combined team gross, including the leader. Base 3%. Excess 7%.
- N3: 3 times combined team gross, including the leader. Base 1.5%. Excess 5%.
- A pure convertible month uses the base slab on the target and the excess. A mixed month stays at zero and is marked pending.
- N1 individual incentive uses unshared self business. The mentor bonus is 10% of eligible members' base-slab incentives after team collected net revenue is strictly above 6 times team gross, excluding the N1 salary. It is not added to cash, ESOP, or due.
- Cash 80% and ESOP 20% are records on the calculated individual or team incentive. Disbursement still requires the existing admin record. The daily job no longer writes a new salary from an appraisal.
- Gold Sheet uses the Bengaluru unit targets. A unit counts only for that employee's own fully collected, unshared closure. A later quarter can qualify again. Approval does not change pay.
- Manager team rows hide the salary-derived eligibility target. Admin summary shows property sale value, net revenue, invoiced, collected, outstanding, disbursed totals, ESOP records, and Gold Sheet eligible rows.

## Examples

Monthly gross 100,000. NE threshold 500,000.

- 499,999 or 500,000: incentive 0.
- 600,000 regular: base 25,000 plus excess 15,000 = 40,000. Cash record 32,000. ESOP record 8,000.
- 600,000 convertible: 30,000 at the 5% base slab.
- N2 leader 100,000 plus one member 80,000. Threshold 720,000. Revenue 1,200,000: base 21,600 plus excess 33,600 = 55,200.
- N1 mentor: member gross 100,000, team revenue 600,001. Member base slab 25,000. Bonus record 2,500. Payable 0 until collection and ESOP treatment are approved.

## Clients

Web incentive, team, appraisal, and admin approval pages use the reconciled figures. Mobile home states that a booking is not an appraisal sale and that approval does not change salary. The browser was not started for this pass.

## Database candidate

Not applied. Forward file `docs/crm-development/phase-9/0078_commission_collections.sql`. SHA-256 `2fdb2bdd1f45760380056c2098f3edcfefe19d4eb2c4f450302b4684ec5a63e9`. Rollback file `0078_commission_collections_rollback.sql`. It adds collection installments with a unique organization and idempotency key. Matching columns: id, org_id, tcf_id, amount_rs, collected_on, idempotency_key, created_by, created_at. Partial collection in the engine is a fraction on the calculation until this table is approved.

## Unresolved

| Decision | Recommendation | Financial impact | Dependency |
| --- | --- | --- | --- |
| Mixed regular and convertible revenue in one month | Fill the threshold with regular revenue, then convertible at the base slab | Can change the payable | Blocked. The month stays unpaid |
| Delayed collection attribution period | Keep the collection in the closure month | Moves incentive between months | Not implemented |
| Shared invoice partial collection | Allocate by share percent | Changes each person's eligible amount | Needs approved 0078 |
| Refunds and clawbacks | A later negative collection, never a silent reversal | Can reduce a paid quarter | Not implemented |
| Mid-month salary or team change | Use the salary and team on the last day of the month | Changes the threshold | Not implemented |
| Mentor bonus collection and ESOP | Follow the same collection ratio, then 80/20, and do not pay it until approved | 2,500 in the example is not payable | Record only |
| Appraisal collection threshold | Count a unit only when the invoice is fully collected | Partial invoices do not qualify | Current behavior |
| Appraisal salary component and effective date | Hike the monthly gross used for incentives, effective the next quarter | Would change later thresholds | Recommendation only |
| Grade or designation change inside a quarter | Use the designation on the last day | Can change the unit target | Not implemented |
| Shared sales appraisal attribution | Count a unit only at 100% | Shared deals do not qualify | Current behavior |
| Outstanding commission recognition | Keep Phase 2 D-FIN-01 and D-FIN-03 open | Recognition event is still undefined | Not changed |

## Tests

Passed: incentive math 11, appraisal math 6, morning brief math 6, approval routes 3, booking attribution 6, target calendar 4, phase 9 PostgreSQL 3. API `tsc --noEmit` passed. Token-blocklist stderr during unit tests is the expected closed database, not a failed assertion.

Not run: full API suite, web browser, physical Android, Windows standalone EPERM. Those remain release blockers.
