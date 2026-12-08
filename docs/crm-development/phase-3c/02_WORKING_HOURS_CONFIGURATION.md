# Working-hours configuration

## Verified existing configuration

| Capability | Evidence | Escalation use |
|------------|----------|----------------|
| Organization timezone | `organizations.settings.timezone`, edited by `apps/api/src/lib/orgSettings.ts` | Timezone only. No hours |
| Tracking timezone, start, end, weekdays | `tracking_settings.timezone`, `start_time` default `09:30`, `end_time` default `20:30`, `active_days` default all seven days. `packages/db/src/schema/index.ts` | GPS attendance. Not a CRM office calendar |
| User timezone | `users.time_zone` | Profile text. Not a schedule |
| Holidays | No table | Absent |
| Breaks | No table | Absent |
| Employee shifts | No table | Absent |
| Overnight intervals | Tracking start/end are same-day text fields | Absent |
| Overrides | No schedule version table | Absent |

`apps/api/src/lib/trackingConfig.ts` and `apps/web/src/app/(dashboard)/locations/settings/page.tsx` edit tracking settings. Attendance policy must not be copied into escalation working hours unless management explicitly approves that reuse. This plan does not reuse it.

Reports hardcode `Asia/Kolkata` in several SQL fragments (`apps/api/src/services/reportService.ts`). That is a display timezone, not a working-hours calendar.

## Proposed calculation

Store one organization escalation schedule. Version it. Compute a persisted `due_at` when the episode row is inserted. The scheduler then compares `due_at` with `clock_timestamp()`. It does not scan leads to rediscover the calendar on every poll.

Working minutes are counted only inside the configured intervals.

| Situation | Proposed result |
|-----------|-----------------|
| Assigned during an open interval with 30 minutes left | `due_at` is start plus 30 working minutes |
| Assigned 10 minutes before close | 10 minutes today, then 20 minutes after the next open |
| Assigned before a weekly off | Timer waits until the next configured open, then counts 30 |
| Assigned exactly at open | 30 working minutes from that instant |
| Assigned exactly at close | Next open plus 30. Closing itself does not count |
| Assigned outside hours | Same as the next open plus 30. No accumulation while closed |
| Missing or invalid schedule | Do not enable the feature. The job escalates nothing and increments an invalid-schedule metric |
| Schedule change while a timer is open | Keep the snapshotted intervals and the already stored `due_at`. New episodes use the new version |

Holidays, breaks, overnight windows, and per-employee schedules are not in the product. They are decisions in `14_MANAGEMENT_DECISION_REGISTER.md`, not assumed behavior.

## Why persist `due_at`

A dynamic deadline would recompute every poll and would move under a schedule edit. A stored `due_at` plus a schedule snapshot gives an indexed due query and a stable executive countdown. Recomputation is a later policy, not the default.
