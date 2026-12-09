# Release Blockers

Production deployment is not authorized. These items stay open until evidence exists. Registering the product roadmap does not close them.

Phase 14 blocker closure on `mvp-local-integration` rechecked the isolated cluster. Refresh now has its own limit. Booking, sole-admin, seed, and migration-failure suites passed on fresh disposable databases. A local Redis plus Postgres lock check skipped the overlapping worker. The 100,000-lead list ran on disposable data. Linux standalone was not run. No physical Android device was attached. PostgreSQL 16 was not available. Windows `next build` still stops on the known standalone symlink EPERM, which is not an RB-01 pass.

| ID | Blocker | Evidence still required |
|----|---------|-------------------------|
| RB-01 | Linux Next.js standalone build | `verify-engineering.yml` run on Ubuntu, standalone directory present. Local Windows EPERM (KI-10) is not a pass |
| RB-02 | Native mobile verification | Emulator or device pass. Jest isolation tests are not a native pass. Phase 7 and Phase 9 physical Android acceptance were not run |
| RB-03 | Broader browser E2E | Desktop Playwright passed login, leads search, pipeline stage, reports, and the login console check. The Pixel 5 project did not open the add-lead form |
| RB-04 | Multi-worker scheduler runtime | Closed for the lock check. Two sessions on disposable Postgres refused the same advisory lock, and a second worker skipped while Redis held `phase14-overlap`. This is not at-most-once external delivery |
| RB-05 | Durable outbox | D-PLAT-01 not approved. Locks are not at-most-once external sends (`phase-1c/06`) |
| RB-06 | Provider sandbox | Meta, WhatsApp, Google, Twilio, Resend, Expo exercised only with mocks or sandbox. No live sends from agent sessions |
| RB-07 | PostgreSQL version parity | Disposable proof was PG 18 locally vs documented PG 16. CI service image is PG 16 and has not been observed on this baseline |

## Also unchanged

- No production database access.
- No marketplace connection.
- Historical migrations are immutable.
- Feature-branch push can start `.github/workflows/ci.yml` (test and build, not hosting deploy). Push still needs explicit approval (`phase-2.1/03_CI_READINESS.md`).

## Phase 3 production release blockers

Management's conditional development acceptance of Phase 3A and Phase 3B does not close these. Phase 3B baseline: `f9b4c65c2c50e0b6db280627f692dcf7c5ce33ab`.

| Item | Status |
|------|--------|
| Native mobile runtime and visual verification | Open. Jest API-isolation tests are not native evidence |
| 100,000-lead benchmark | Run on `propninja_phase14_perf100k_test`. Insert 59s. Latest-50 execution 39 ms. Name search execution 65 ms. The plan still reads the active-lead index before the limit |
| Linux standalone build | Open. Same as RB-01 |
| Full monorepo regression suite | Open. Focused suites are not a full `pnpm test` |
| Concurrent production-like load testing | Open. Not run |
| Refresh endpoint rate-limit policy | Closed. `POST /api/auth/refresh` allows 30 requests per minute per IP by default (`REFRESH_RATE_LIMIT_MAX`, `REFRESH_RATE_LIMIT_WINDOW_MS`). Unit recovery and disposable rotation passed |
| Final integrated screenshot evidence | Open. Phase 3A frames include misnamed and emulation artifacts. See `phase-3/screenshots/final-acceptance/README.md` |
| Final live duplicate-form verification | Open. The 409 contract test is not a live form submission |
| Responsive browser verification | Open. Phase 3B device-metrics override did not shrink the embedded canvas |
| Mixed-version ownership writer cutover | Open. Drain old writers, apply migration 0073, deploy the episode-aware API together. Do not backfill episode UUIDs. Do not execute this cutover from the acceptance commit |
| Personal call-log upload | Local discard is built on `phase-3c-1r-calling-privacy-remediation` and is not production-accepted. Old apps can still transmit. The server persists nothing. Historical retention is a separate open item |
| Historical `agent_call_logs` retention | Open. No cleanup is approved |
| Android distribution channel | Open. Public Play `READ_CALL_LOG` eligibility is not granted |
| Physical Android and dual-SIM proof | Open. Not run |
| Device-evidence residual risk | Open. A modified client can still invent a call-log id. This is not carrier proof |
| iOS without call-log evidence | Open. Those calls do not stop the timer unless a later policy says otherwise |
| Operational call dedupe | Open. Do not attach a legacy `POST /api/calls/log` because one session is open. A future evidence-aware submit must send the issued session id. The candidate was not changed. |
| Phase 3B PostgreSQL regression after 3C.1R | Open. Not run |
| Dedicated TCF regression | Open. No formula test was run. TCF source was not edited |
| Request and infrastructure privacy | Open. The bulk route unit test does not prove production log pipelines |
