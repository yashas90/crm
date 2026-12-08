# Module Implementation Tracker

**Baseline for new work:** `phase-2.1-consolidated-baseline` @ `4e6acdc`  
**Next step:** Phase 5 simplified developers and projects is locally complete and ready for Phase 6. Phase 9 remains deferred. Confirmed-booking achievement stays deferred to Phase 7. Phase 4A keeps conditional local acceptance. Phase 3B and Phase 3C.1R are conditionally accepted for local development only. D-3C-01 through D-3C-13 are approved. The migration review is `phase-3c/60_EXACT_PERSONAL_SIM_SCHEMA_APPROVAL_CANDIDATE.md`. Do not start Phase 3C.2A until that SQL is approved. Do not attach a legacy call log to a session merely because one session is open.

Lead Management has a local implementation branch. Do not start another module from `main`.

| Module | State | Branch | Open decisions before build | Notes |
|--------|-------|--------|-----------------------------|-------|
| Lead Management | 3A CONDITIONALLY ACCEPTED FOR LOCAL DEVELOPMENT. 3B CONDITIONALLY ACCEPTED FOR LOCAL DEVELOPMENT | `phase-3b-follow-up-management` | Accepted baseline `f9b4c65`. Evidence: `phase-3b/25_PHASE_3B_FINAL_VERIFICATION_REPORT.md`. Phase 3C implementation is not started | Isolated database only. Production blockers stay open |
| Sales Executive Workspace | PHASE 4A CONDITIONAL LOCAL ACCEPTANCE | `phase-4a-individual-target-management` | Talk-time formula frozen (D-CALL-02). Exotel excluded. Booking achievement deferred to Phase 7 | Evidence: `phase-4a/IMPLEMENTATION_REPORT.md` |
| Projects and Developers | PHASE 5 SIMPLIFIED SCOPE COMPLETE | `phase-5-projects-developers` | Developer is `projects.builder_name`. No new tables. Detailed catalogue, inventory, and pricing stay out of this phase | Evidence: `phase-5/IMPLEMENTATION_REPORT.md` |
| Site Visit Management | NOT STARTED | — | D-VISIT-02 keep GPS rules. D-SALE-01 open for credit | Reuse visit APIs |
| Bookings and Sales | NOT STARTED | — | D-SALE-03, D-SALE-04. Incentive formulas frozen | Bookings are unit status + documents today |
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
