# Management decision register

D-3C-01 through D-3C-07 are approved. The exact text is `17_APPROVED_MANAGEMENT_DECISIONS.md`. The table below is the historical recommendation that management replaced. Do not treat it as the current policy.

D-3C-08 is approved. The current log still cannot prove a call. The provider portion of D-3C-08 is superseded for the primary workflow by personal SIM calling (`41_PERSONAL_SIM_CALLING_ARCHITECTURE.md`). `35_PROVIDER_VERIFICATION_PROTOCOL.md` stays historical and is not the primary plan.

Pending, and not approved by the protocol:

| ID | Pending question |
|----|------------------|
| D-3C-09 | Whether a trusted receipt exactly equal to `due_at` is late. The proposal is that equality is late. It is not confirmed |
| D-3C-10 | Whether a manager linked after `missing_manager` may receive one later notification. The design sends none |
| D-3C-11 | Whether a verified call also becomes one `call_records` row and affects talk-time, TCF, or incentives. The stores stay separate |

| ID | Problem | Evidence | Options | Recommendation | Impact | Approval |
|----|---------|----------|---------|----------------|--------|----------|
| D-3C-01 | No CRM working-hours calendar exists | `organizations.settings` has timezone only. `tracking_settings` is GPS attendance (`09:30`–`20:30`, all days). No holiday, break, overnight, or per-person schedule | A. New `escalation_schedules` row. B. Reuse tracking settings. C. Hardcode hours | A. Weekday same-day windows. Holidays, breaks, overnight, and personal shifts wait | Business: which days count. Technical: one schedule table. Schema: yes | Mandatory before build |
| D-3C-02 | Which stored event stops the timer | Contact matrix. No table stores the episode UUID. Manual call rows exist. The phase-3 proposal list is not approved | A. `call_records` with status `completed` only. B. Also `missed`, `rejected`, `failed`. C. Also notes, status changes, WhatsApp, or visits | A as the minimum verified success. B only with an explicit yes. Reject C | A missed call either escalates or does not | Mandatory. D-LEAD-08 already says this is undecided |
| D-3C-03 | Which user is the responsible manager | `reporting_to_id` and `general_manager_id` are both nullable. Site-visit code fans out to every admin. No teams table | A. `reporting_to_id` then `general_manager_id`, else `missing_manager`. B. All admins. C. Every manager who can see the lead | A | One inbox row versus a fan-out. Schema stores one manager id or `missing_manager` | Mandatory |
| D-3C-04 | Schedule edit while a timer is open | No versioned calendar today | A. Freeze `due_at`. B. Recompute open rows | A | Executives keep a stable countdown | Mandatory |
| D-3C-05 | Server receipt at or before `due_at` arrives after the job commits | Poll delay makes this possible. Client `started_at` is not trustworthy | A. Keep `escalated_at` and set stop fields. Label stays escalated. B. Mark `superseded_by_timely_attempt` when receipt `<= due_at` | A until management wants B. Do not delete the row either way | Manager metrics | Mandatory |
| D-3C-06 | Disable and re-enable | Flag is only a proposal | A. Resume the same `due_at`. B. Drop open timers. C. Restart 30 minutes | A. No new fabricated starts | Open episodes may escalate after a pause | Mandatory |
| D-3C-07 | Holidays and breaks | Absent from schema | A. Out of 3C. B. Add a date list now | A | Some calendar days will count as working | Mandatory to exclude them, or the schema grows |

## Resolved from approved policy and source

| Topic | Resolution |
|-------|------------|
| Durable start timestamp | It does not exist. Insert it only when `episodeReplaced` is true. Do not backfill. Schema approval still required |
| Activation cutoff | `enabled` default false and `activated_at`. Lazy init and historical rows are excluded by that rule |
| Notification dedupe | `notifications` cannot enforce it. The episode primary key can. Schema approval required |
| Unassignment, archive, reassignment | Stop the row. Do not delete it. A new episode inserts a new row |
| First-contact SLA | Leave `sla_breached_at` and `slaBreachJob` alone |
| Status `new` only | Rejected by the approved rule that every reassignment starts a new timer, including leads that are no longer `new` |
