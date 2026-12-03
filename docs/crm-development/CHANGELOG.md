# CRM Development Changelog

## 2026-12-03 — Phase 1B security and reliability (acceptance candidate with blockers)

Branch: `phase-1b-security-and-reliability` (from `218b69d`).  
Report: `phase-1b/20_PHASE_1B_FINAL_REPORT.md`.

### Added

- `SCHEDULER_MODE` (`auto` | `bullmq` | `legacy` | `disabled`) ownership plan (`schedulerMode.ts`)
- `runExclusiveJob` / `withJobExecutionLock` (Redis NX + ownership release, Postgres advisory fallback)
- Web `dashboard-paths.ts` shared session-gate prefixes (incl. `/locations*`, `/calling-data`)
- `.gitattributes` / `.editorconfig` LF policy
- Tests: scheduler mode, job locks, logger redaction, contact-pool authz, location/security audit authz, mobile API isolation

### Changed

- SLA breach, task-due, follow-up reminder, WhatsApp blaster, age-out, purge, tracking-health jobs run under exclusive locks
- `startBackgroundJobs` no longer starts overlapping legacy timers when BullMQ owns them
- Boot Google Ads / follow-up notification / report email jobs skipped when `SCHEDULER_MODE=disabled`
- Mobile `assertDevApiIsolation` refuses production URLs in automated tests regardless of override

### Security / privacy

- Portal webhook failures log `tokenFingerprint` (first 4 chars) instead of the token
- Logger redacts sensitive metadata keys

### Blocked on this workstation

- Repo-wide CRLF lint (renormalize pending approval)
- Web `next build` standalone symlink EPERM (verify on Linux CI)

### Not in this phase

- Schema/migrations, auth redesign, business-rule changes, deploy, Phase 1C

## 2026-12-03 — Phase 1A engineering baseline (accepted with blockers)

Branch: `phase-1a-engineering-baseline` (from `1a415e1`).  
Report: `phase-1a/13_PHASE_1A_FINAL_REPORT.md`.

### Added

- `.cursor/rules/00`–`09` persistent project rules
- `docs/crm-development/*` knowledge hub + phase-1a progress/final report
- Fail-closed DB guards (`assertSafeDatabaseTarget` + CLI/tests)
- Root `db:safety-check` / `db:safety-test`; wipe/seed wrappers
- Mobile `__DEV__` production API isolation

### Fixed

- Types Lead fixture tsc drift
- Mobile TypeScript/test baseline failures
- `@propninja/db` Biome CRLF on touched files
- CI disposable database `propninja_ci`

### Security / safety

- Wipe/seed: disposable DB name + live `current_database()`; cloud/staging/`NODE_ENV=production` never overridable
- Loopback alone insufficient (tunnel protection)
- `reset-admin` requires `CONFIRM_RESET_ADMIN=yes`

### Blocked on this workstation

- Full turbo lint (pre-existing CRLF)
- Web `next build` standalone symlink EPERM

### Not in this phase

- Auth redesign, scheduler hardening, schema/migrations, product features, deploy, Phase 1B
