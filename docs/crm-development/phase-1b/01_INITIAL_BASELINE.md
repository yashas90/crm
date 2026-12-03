# 01 — Initial Baseline

## Git

| Item | Value |
|------|-------|
| Starting branch | `phase-1a-engineering-baseline` |
| Starting HEAD | `218b69df428e52ce94e96d09bf6a042d5fc90a5e` |
| Working tree at branch | Clean (only new `docs/crm-development/phase-1b/` after create) |
| Phase 1B branch | `phase-1b-security-and-reliability` (created from 218b69d) |

## Phase 1A commits verified

- `8a3912b` — Discovery baseline
- `eabc1a5` — Persistent project rules
- `41fc889` — Engineering baseline fixes
- `13f2a44` — Database safety and environment isolation
- `218b69d` — Phase 1A acceptance documentation

## Prior inventory (Phase 1A)

92 tables, 73 migrations, 364 API method registrations, 68 web pages, 32 mobile screens, 112 permissions, 3 roles, 21 job files, 227 test files, ~1,070 test declarations — treated as prior verified inventory, not immutable.

## Auth note

Web JWT already HttpOnly. Phase 1B does **not** redesign authentication. Session marker cookie `propninja_session=1` gates Next.js middleware only.
