# CRM Development Changelog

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
