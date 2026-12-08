# Phase 3C progress

- Current classification: PHASE 3C PARTIALLY COMPLETE — SPECIFIC REMAINING BLOCKERS. Phase 4 is not ready.
- The missing-manager blocker is trigger `lead_assignment_escalations_guard`: clearing `notification_retry_at` while unresolved and enabled raises SQLSTATE `P0001` (`recovery retry cannot be cleared while escalation is enabled`). Proposed, unapplied migration `0075_missing_manager_recovery_delivery.sql` adds `AND NEW.notification_delivered_at IS NULL`. It is not in the journal. Migration 0074 was not changed. The delivery regression test stays red until that migration is approved and applied.
- Browser: admin login and the escalation page were opened on local ports 3018 and 3014. The schedule form did not stay loaded because later cookie requests returned 401. Physical Android validation was not run.
- Implementation branch: `phase-3c-1r-calling-privacy-remediation`, from `e235eb89558c56443146342a68e97810d1e49a56` on `phase-3c-lead-escalation`.
- Phase 3B: conditionally accepted for local development. Not production acceptance.
- Schema classification: PHASE 3C PARTIALLY COMPLETE — SPECIFIC BLOCKERS. Migration 0074 was applied only to disposable `propninja_phase3c_migration_test` on `127.0.0.1:5434`.
- 3C.1R classification: CONDITIONALLY ACCEPTED — LOCAL DEVELOPMENT ONLY. Not production acceptance. See `69_PHASE_3C_1R_CONDITIONAL_LOCAL_ACCEPTANCE.md`.
- Decisions D-3C-01 through D-3C-15 are approved. D-3C-14 keeps the first overdue notice after a late contact. D-3C-15 stores previous-episode evidence as ineligible. This batch does not resolve a timer.
- Corrected candidate, not applied: `60_EXACT_PERSONAL_SIM_SCHEMA_APPROVAL_CANDIDATE.md`. Corrections: `67_FINAL_SCHEMA_INTEGRITY_CORRECTIONS.md`. The isolated first run is one transactional migration with an ordinary unique index.
- 3C.1R report: `68_PHASE_3C_1R_CALLING_PRIVACY_IMPLEMENTATION_REPORT.md`. Acceptance: `69_PHASE_3C_1R_CONDITIONAL_LOCAL_ACCEPTANCE.md`.
- Evidence-aware call logs must send the issued session id. A legacy log with no session id stays Level 0. The candidate in `60` now says that. It also makes the first escalation timestamp writable once, evidence append-only, and contact resolution inseparable from eligible evidence.
- Local implementation branch: `phase-3c-accelerated-implementation`. Report: `70_ACCELERATED_IMPLEMENTATION_REPORT.md`.
- Phase 4 is not started. Production release is not authorized.
