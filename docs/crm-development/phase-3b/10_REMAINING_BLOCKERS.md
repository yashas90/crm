# Remaining blockers

Phase 3B is conditionally accepted for local development at `f9b4c65c2c50e0b6db280627f692dcf7c5ce33ab`. Evidence: `25_PHASE_3B_FINAL_VERIFICATION_REPORT.md`. That acceptance does not close the production release blockers.

Production cutover still requires draining old ownership writers, applying migration 0073, and deploying the episode-aware API together. Do not backfill historical episode UUIDs. Do not run that cutover from this documentation change.

The product-decision bullets below this table are historical. Exception persistence, negotiation enforcement, the concurrency matrix, and signed-in sessions are closed for local development by the acceptance report. They are not production evidence.

| Blocker | Phase 3B result |
|---------|-----------------|
| Native mobile runtime and visual verification | Still open. No emulator was launched |
| 100,000-lead benchmark | Not run |
| Linux standalone build | Not run |
| Full monorepo regression suite | Not run. Focused commands are in `09_TEST_AND_RUNTIME_EVIDENCE.md` |
| Concurrent production-like load testing | Not run |
| Refresh endpoint rate-limit policy | Unchanged. No threshold was introduced |
| Final integrated screenshot evidence | Phase 3A index now identifies misnamed and emulation frames. No replacement frames were fabricated |
| Final live duplicate-form verification | Not re-submitted. The 409 contract test still covers the response shape |

Phase 3B also leaves these product decisions open:

- Exception table and lifecycle.
- Whether `negotiation` should require a next action.
- A live two-session completion race was not executed. The row lock and duplicate check are in the completion transaction.
- Signed-in browser evidence for the new follow-up controls is recorded separately in the test evidence file.

Phase 3C, commission, TCF, incentives, marketplace wiring, push, merge, and deploy were not started.
