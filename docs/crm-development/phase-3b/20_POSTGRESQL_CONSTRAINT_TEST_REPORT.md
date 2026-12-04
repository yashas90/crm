# PostgreSQL constraint test report

Command: `pnpm --filter @propninja/api test -- src/services/followUpException.pg.test.ts`

Database: `propninja_phase3a_test` on `127.0.0.1:5434`. The test file refuses any other URL.

Result: 5 tests passed.

Covered directly in PostgreSQL:

- Empty, space, tab, newline, and vertical-tab reasons rejected.
- Leading space rejected.
- Reason `v`, a single character, and 1000 characters accepted inside a rolled-back transaction.
- 1001 characters rejected.
- Sub-hour and fractional durations rejected. 1, 48, and 168 hours accepted. 169 rejected.
- Resolution combinations for null actor, null reason, human without user, system with user, invalid actor, invalid reason, resolution before creation, expiry before expiry, and unresolved metadata rejected.
- Valid human and system resolutions accepted inside a rolled-back transaction.
- A second unresolved row for one lead rejected with unique violation `23505`.
- Closing the row allows a replacement. Both rows remain.
- A second session waiting on `FOR UPDATE` was observed in `pg_stat_activity` with `wait_event_type = 'Lock'`.

The history-less `assignLead` path stored three distinct episode UUIDs and added only one `lead_assignments` row, for the call with history enabled.
