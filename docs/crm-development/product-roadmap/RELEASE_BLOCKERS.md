# Release Blockers

Production deployment is not authorized. These items stay open until evidence exists. Registering the product roadmap does not close them.

| ID | Blocker | Evidence still required |
|----|---------|-------------------------|
| RB-01 | Linux Next.js standalone build | `verify-engineering.yml` run on Ubuntu, standalone directory present. Local Windows EPERM (KI-10) is not a pass |
| RB-02 | Native mobile verification | Emulator or device pass. Jest isolation tests are not a native pass |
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
