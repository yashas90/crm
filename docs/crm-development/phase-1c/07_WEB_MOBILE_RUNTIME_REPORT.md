# 07 — Web / Mobile Runtime Report

## Web

- Path-gate unit tests for `/locations*` and `/calling-data` — **pass**.
- Full browser smoke against local Next on this workstation — **not completed** (API-only runtime used; Playwright remains CI job).
- Standalone build — **blocked locally** (EPERM); CI workflow prepared.

## Mobile

- `apiBaseUrl` isolation tests — **pass**.
- `tsc --noEmit` — green in prior Phase 1B/1C sampling.
- Emulator/Maestro — **not run** (no authorized SDK/emulator install). Expo web export deferred to CI workflow step.

## Screenshots

No synthetic UI screenshots captured (API-focused runtime). Evidence is HTTP status matrix in `04_RUNTIME_WORKFLOW_TEST_MATRIX.md`.
