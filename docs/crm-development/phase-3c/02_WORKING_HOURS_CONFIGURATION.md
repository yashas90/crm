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

## Approved calculation

D-3C-01 is approved. The interval is `[10:00, 19:00)` in `Asia/Kolkata`. Tuesday through Sunday count. Monday does not. Opening is included. Closing is excluded. The threshold is 30 accumulated working minutes. Wall-clock conversion uses `timezone('Asia/Kolkata', timestamptz)`, not the database server's TimeZone and not the operating system zone. Stored deadlines are `timestamptz` (microseconds).

The deadline is the instant at which 30 working minutes have elapsed. Escalation is eligible when `clock_timestamp() >= due_at` and the row is still unresolved and not escalated. A trusted receipt is timely only when `contact_receipt_at < due_at`. Equality with `due_at` is not timely. A receipt that is timely but processed later keeps that receipt and is classified `timely_processed_late`.

| Start in Asia/Kolkata | `due_at` in Asia/Kolkata |
|-----------------------|--------------------------|
| Tuesday 09:00 | Tuesday 10:30 |
| Tuesday 10:00 | Tuesday 10:30 |
| Tuesday 10:15 | Tuesday 10:45 |
| Tuesday 18:30 | Tuesday 19:00 |
| Tuesday 18:45 | Wednesday 10:15 |
| Tuesday 18:59 | Wednesday 10:29 |
| Tuesday 19:00 | Wednesday 10:30 |
| Tuesday 21:00 | Wednesday 10:30 |
| Sunday 18:30 | Sunday 19:00 |
| Sunday 18:50 | Tuesday 10:20 |
| Sunday 19:00 | Tuesday 10:30 |
| Monday 12:00 | Tuesday 10:30 |

An assignment one minute before close is the Tuesday 18:59 row. An assignment at opening is Tuesday 10:00. An assignment at closing is Tuesday 19:00. An exact 30-minute span from Tuesday 10:00 ends at Tuesday 10:30:00.

A schedule change does not move an existing `due_at`. Invalid timezone, an empty working-day list, or `opens_at >= closes_at` is rejected and cannot be enabled. The API returns `serverNow` from `clock_timestamp()`, `dueAt`, whether the Kolkata wall clock is inside the snapshot interval, accumulated working minutes, remaining working minutes, and whether `serverNow >= dueAt`. The client clock is display-only.

Holidays and breaks are excluded by D-3C-07. A holiday on Tuesday through Sunday still counts. The function takes the snapshot as data so a later calendar can be passed in without a second engine. `due_at` stays stored so polls do not recompute it.
