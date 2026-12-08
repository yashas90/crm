# Phase 4 — Sales executive workspace

Classification: **PHASE 4 CONDITIONALLY ACCEPTED — PHASE 5 READY**

Baseline: `6791d0cb1fde6c14f740e1a87fa5005a21640e8b`

## Done

- Read-only workspace aggregation on `GET /api/dashboard/workspace`.
- Web workspace at `/workspace` for agent, manager, and admin.
- Mobile home queue on the existing Expo home screen.
- Monthly call, site-visit, and booking progress reuse the agent-target actuals.
- Queue is deduped by lead. There is no dismiss path around Phase 3B follow-up rules.

## Management decision

`agent_targets` stores monthly calls, site visits, bookings, and revenue only. Daily call, daily talk-time, daily follow-up, and daily site-visit targets are not stored and were not invented.

## Release checks still open

- Physical Android personal-SIM evidence was not run.
- The web production standalone copy still fails on Windows symlink creation.
- Expo was typechecked and was not launched on a device.
- No production deploy and no remote push.
