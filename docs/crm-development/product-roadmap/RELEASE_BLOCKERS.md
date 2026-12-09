# Release Blockers

Production deployment is not authorized. These items stay open until evidence exists. Registering the product roadmap does not close them.

Phase 14 on `mvp-local-integration` rechecked the isolated databases and did not close the items below. Windows `next build` still stops on the known standalone symlink EPERM. That is not an RB-01 pass. No physical Android device was attached. The 100,000-lead benchmark was not run. Refresh still has no dedicated rate limit.

| ID | Blocker | Evidence still required |
|----|---------|-------------------------|
| RB-01 | Linux Next.js standalone build | `verify-engineering.yml` run on Ubuntu, standalone directory present. Local Windows EPERM (KI-10) is not a pass |
| RB-02 | Native mobile verification | Emulator or device pass. Jest isolation tests are not a native pass. Phase 7 and Phase 9 physical Android acceptance were not run |
| RB-03 | Broader browser E2E | Playwright coverage of the flows a batch changes. Phase 1C did not re-run full browser E2E |
| RB-04 | Multi-worker scheduler runtime | Two workers against disposable Postgres and Redis. Unit locks passed in Phase 2.1; integration lock test needs `PHASE1C_DATABASE_URL` |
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
| 100,000-lead benchmark | Open. Not run |
| Linux standalone build | Open. Same as RB-01 |
| Full monorepo regression suite | Open. Focused suites are not a full `pnpm test` |
| Concurrent production-like load testing | Open. Not run |
| Refresh endpoint rate-limit policy | Open. No new threshold was added |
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
