# Module Implementation Tracker

**Baseline for new work:** `phase-2.1-consolidated-baseline` @ `4e6acdc`  
**Next step:** Phase 3B is conditionally accepted for local development. D-3C-01 through D-3C-07 stay approved. The provider portion of D-3C-08 is superseded by personal SIM calling (`phase-3c/41_PERSONAL_SIM_CALLING_ARCHITECTURE.md`). D-3C-09 through D-3C-11 are pending. The device-evidence choice for D-3C-02 is pending. Do not create an Exotel account, and do not start Phase 3C.2.

Lead Management has a local implementation branch. Do not start another module from `main`.

| Module | State | Branch | Open decisions before build | Notes |
|--------|-------|--------|-----------------------------|-------|
| Lead Management | 3A CONDITIONALLY ACCEPTED FOR LOCAL DEVELOPMENT. 3B CONDITIONALLY ACCEPTED FOR LOCAL DEVELOPMENT | `phase-3b-follow-up-management` | Accepted baseline `f9b4c65`. Evidence: `phase-3b/25_PHASE_3B_FINAL_VERIFICATION_REPORT.md`. Phase 3C implementation is not started | Isolated database only. Production blockers stay open |
| Sales Executive Workspace | NOT STARTED | — | Talk-time formula frozen (D-CALL-02). Exotel excluded | Reuse dialer, contact pool, combined reports |
| Projects and Developers | NOT STARTED | — | D-PROJ items in Phase 2 PRD; no marketplace | Reuse `projects`, `project_units`, documents |
| Site Visit Management | NOT STARTED | — | D-VISIT-02 keep GPS rules. D-SALE-01 open for credit | Reuse visit APIs |
| Bookings and Sales | NOT STARTED | — | D-SALE-03, D-SALE-04. Incentive formulas frozen | Bookings are unit status + documents today |
| Marketing Intelligence | NOT STARTED | — | D-MKT-01, D-MKT-02 | No live ad accounts |
| Finance and Incentives | NOT STARTED | — | D-FIN-01, D-FIN-03. D-COMP-01 freeze | Tracker, not statutory accounting, unless later approved |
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
