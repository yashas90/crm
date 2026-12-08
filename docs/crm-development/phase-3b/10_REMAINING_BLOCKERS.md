# Remaining blockers

Development verification is in `25_PHASE_3B_FINAL_VERIFICATION_REPORT.md`. Phase 3B does not close the production release blockers. Production cutover still requires draining old ownership writers, applying migration 0073, and deploying the episode-aware API together.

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
