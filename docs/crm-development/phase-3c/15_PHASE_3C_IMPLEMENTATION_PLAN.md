# Phase 3C implementation plan

Not started. Each batch needs its own authorization. Schema changes need a separate approval from this planning note.

## Phase 3C.2 — persistence and timer

After D-3C-01 through D-3C-07 and the schema in `08_DATABASE_OPTIONS_AND_SCHEMA_PROPOSAL.md` are approved:

- Hand-written migration. No `drizzle-kit` generate from the stale snapshot.
- Working-minute function with the tests in the acceptance matrix.
- Insert and stop the episode row inside the existing assignment, reassignment, release, archive, and approved contact transactions.
- `clock_timestamp()` after the lead lock.
- Feature flag default off.
- No job and no UI in this batch.

## Phase 3C.3 — notification and screens

- Exclusive job `assignment-escalation`, about one minute, batch 100, push disabled.
- Manager centre and executive countdown on web.
- The same countdown and the existing mobile inbox.
- Server state is authoritative.

## Phase 3C.4 — verification

- PostgreSQL concurrency pairs with lock-wait evidence.
- Security cases in `12_SECURITY_AND_PERFORMANCE_PLAN.md`.
- SLA, round-robin, duplicate, and Phase 3B regression.
- Signed-in browser sessions.
- Native mobile remains a production gate unless that run is explicitly in the batch.

## Phase 3D

Integrated Lead Management QA for 3A, 3B, and 3C after 3C is accepted for local development. Not part of 3C.1.

Phase 4 is not planned here.
