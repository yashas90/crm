# Personal SIM calling readiness

8 December 2026. Branch `phase-3c-lead-escalation`. Starting and ending documentation commit is recorded in git. Phase 3B acceptance `f9b4c65c2c50e0b6db280627f692dcf7c5ce33ab` is an ancestor. No product code, dependency, schema, migration, call, or provider account was added.

## Verdict

PERSONAL SIM CALLING ARCHITECTURE READY — DEVICE EVIDENCE POLICY APPROVAL REQUIRED

The dialer path is already the personal SIM. The architecture for sessions, correlation, privacy, and fail-closed escalation is written. Strict contact verification is not ready. Level 2 device evidence is not Level 4 telecom evidence, and D-3C-02 has not been interpreted for it.

## Inventory

See `42_EXISTING_NATIVE_CALLING_FEATURE_AUDIT.md`. Expo 53 and React Native 0.79.6 already build a Kotlin call-log module at prebuild. Expo Go cannot run it. Extend that module later. Do not switch frameworks. Do not make PropNinja the default dialer.

## Blockers before implementation of evidence

- Written Mode A or Mode B decision for D-3C-02.
- If Mode B: Play declaration or a build that does not request `READ_CALL_LOG`.
- Legal review of personal-device call-log collection.
- A design change, in a later phase, so a missing log is not saved as `no_answer`, and so bulk sync does not upload unrelated personal calls.
- Physical device tests in `50_NATIVE_CALLING_TEST_AND_ACCEPTANCE_MATRIX.md`.

## Blockers before production release

All of the above, plus the existing production blockers for Phase 3B and Phase 3C. D-3C-09, D-3C-10, and D-3C-11 are still pending. Migration 0074 does not exist and is not approved. Escalation code is not started. iOS cannot supply Android call-log evidence.

## Roadmap, not started

1. Management chooses Mode A or Mode B.
2. If Mode B, distribution and legal review.
3. A later implementation phase: server session, filtered evidence upload, disposition kept separate, no timer writes until the chosen mode allows them.
4. Device test on physical SIMs.
5. Web-to-mobile request only after the phone path is accepted. Push remains a separate review.

Phase 3C.2 and Phase 4 are not started.
