# 07 — Scheduler Architecture

## Modes (`SCHEDULER_MODE`)

| Mode | Behavior |
|------|----------|
| `auto` (default) | Redis → BullMQ owns overlapping + exclusive BullMQ jobs; in-process-only jobs still start. No Redis → full legacy. |
| `bullmq` | Require Redis. On failure → **disabled** (fail closed). No overlapping legacy. |
| `legacy` | In-process only; ignore Redis for scheduling ownership. |
| `disabled` | No background schedulers (incl. Meta continuity + boot Google Ads / report email / followup notification). |

Vitest / `VITEST=true` → forced disabled plan for `startBackgroundJobs`.

## Ownership rules

1. One active scheduling owner per overlapping business job.
2. Meta lead continuity remains independent of Redis (documented exception) unless disabled.
3. In-process-only jobs (WhatsApp blaster, contact pool, approval, leaderboard) are not on BullMQ repeatable set — they stay in-process when schedulers are active.
4. Sanitized startup log emits mode + registered job id lists.

## Railway

Do not change live Railway env in Phase 1B. Operators may set `SCHEDULER_MODE` deliberately; default `auto` matches prior Redis-based intent without dual-running overlaps.
