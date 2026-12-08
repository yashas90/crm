# Module Implementation Tracker

**Baseline for new work:** `phase-2.1-consolidated-baseline` @ `4e6acdc`  
**Next step:** Phase 7 needs approval of `phase-7/0077_sales_bookings.sql` before confirmed-booking achievement can be stored. Phase 9 remains the next MVP module after that acceptance. Phase 6, Phase 5, Phase 4A, Phase 3B, and Phase 3C.1R keep their recorded local acceptance. D-3C-01 through D-3C-13 are approved. The migration review is `phase-3c/60_EXACT_PERSONAL_SIM_SCHEMA_APPROVAL_CANDIDATE.md`. Do not start Phase 3C.2A until that SQL is approved. Do not attach a legacy call log to a session merely because one session is open.

Lead Management has a local implementation branch. Do not start another module from `main`.

| Module | State | Branch | Open decisions before build | Notes |
|--------|-------|--------|-----------------------------|-------|
| Lead Management | 3A CONDITIONALLY ACCEPTED FOR LOCAL DEVELOPMENT. 3B CONDITIONALLY ACCEPTED FOR LOCAL DEVELOPMENT | `phase-3b-follow-up-management` | Accepted baseline `f9b4c65`. Evidence: `phase-3b/25_PHASE_3B_FINAL_VERIFICATION_REPORT.md`. Phase 3C implementation is not started | Isolated database only. Production blockers stay open |
| Sales Executive Workspace | PHASE 4A CONDITIONAL LOCAL ACCEPTANCE | `phase-4a-individual-target-management` | Talk-time formula frozen (D-CALL-02). Exotel excluded. Booking achievement deferred to Phase 7 | Evidence: `phase-4a/IMPLEMENTATION_REPORT.md` |
| Projects and Developers | PHASE 5 SIMPLIFIED SCOPE COMPLETE | `phase-5-projects-developers` | Developer is `projects.builder_name`. No new tables. Detailed catalogue, inventory, and pricing stay out of this phase | Evidence: `phase-5/IMPLEMENTATION_REPORT.md` |
| Site Visit Management | PHASE 6 CONDITIONAL LOCAL ACCEPTANCE | `phase-6-site-visit-management` | D-VISIT-02 GPS rules stay as they are. D-SALE-01 stays open. Confirmation is `confirmed_by_client`, not a new status | Evidence: `phase-6/IMPLEMENTATION_REPORT.md` |
| Bookings and Sales | PHASE 7 SCHEMA APPROVAL REQUIRED | `phase-7-bookings-sales` | Confirm booking-time owner is the lead assignee, not D-SALE-01 visit credit. Confirm a later cancellation leaves no confirmed count. D-SALE-03 and D-SALE-04 stay open | Evidence: `phase-7/IMPLEMENTATION_REPORT.md`. SQL is not applied |
| Marketing Intelligence | NOT STARTED | — | D-MKT-01, D-MKT-02 | No live ad accounts |
| Finance and Incentives | POLICY APPROVED — PHASE 9 DEFERRED | — | Phase 2 D-FIN-01 and D-FIN-03 stay open. 2026-12-08 D-P9-FIN and D-P9-APP rules are recorded and not built. Unresolved calculation cases stay in the decisions file | Do not change current formulas or add financial tables in Phase 4A |
| WhatsApp and Automation | NOT STARTED | — | D-COMM-01, D-COMM-03. D-PLAT-01 outbox before scale-up. D-AI-02 no autonomous send | Do not send live messages |
| CEO Command Centre | NOT STARTED | — | Metric sources must reuse report APIs | No second calculation layer |
| AI Intelligence | NOT STARTED | — | D-AI-02. Recordings/Exotel excluded | Human approval required for any customer text |
| Web and Mobile Redesign | NOT STARTED | — | Design standards incremental from Phase 3 | Do not restyle all screens inside a module batch |

## Per-module sequence (when a prompt arrives)

1. Read the module PRD and feature IDs.
2. List reusable tables and APIs.
3. List unanswered decisions and stop if the batch needs them.
4. Present the plan.
5. Implement only the approved batch on a branch from the latest accepted baseline.
6. Add regression tests. Use synthetic data. No production and no live provider calls.
7. Update this tracker and the feature registry with evidence.
8. Small local commits. No push, merge to `main`, or deploy unless asked.
