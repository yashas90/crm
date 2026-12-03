# 08 — Scheduler Implementation

## Files

- `apps/api/src/lib/schedulerMode.ts` — parse/resolve plan
- `apps/api/src/jobs/startBackgroundJobs.ts` — ownership enforcement
- `apps/api/src/index.ts` — gate boot-only jobs on `disabled`
- `apps/api/src/lib/schedulerMode.test.ts`

## Before

When BullMQ started successfully, overlapping in-process timers still started (age-out, purges, tracking health, SLA, task-due) “for first boot lag,” causing duplicate execution.

## After

BullMQ success path starts **only** in-process-only jobs + Meta continuity + memory prune. Overlapping jobs are BullMQ-owned.

Auto fallback to full legacy only if BullMQ startup fails under `auto`. Under `bullmq`, failure fails closed.
