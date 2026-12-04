# Approved migration implementation

Commit baseline: `839fda2db57bdf741877328ad03cf94d9bb1f2b6`.

Migration `packages/db/migrations/0073_lead_follow_up_exceptions.sql` matches the approved candidate: nullable `leads.assignment_episode_id` with no default and no backfill, plus `lead_follow_up_exceptions` with 13 columns, two foreign keys, three checks, and two explicit indexes. The journal entry is idx 73. This repository’s Drizzle snapshot chain still stops at `0000_snapshot.json`. Generating a 0073 snapshot from that file would rewrite the whole schema, which was not authorized.

Applied only to `propninja_phase3a_test` on `127.0.0.1:5434`. Before migration: 100 leads, 0 assignment rows, episode column absent. After migration: 100 leads, 0 assignment rows, 0 episode values, the approved column, table, keys, checks, and indexes present.

Production cutover is not part of this change. Old ownership writers must be drained before this migration is applied in production, because they do not maintain `assignment_episode_id`.
