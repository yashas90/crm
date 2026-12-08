# Web and mobile product requirements

Not implemented. Manager and executive screens read server fields: start, deadline, remaining working minutes, paused outside the Kolkata interval, escalation state, and missing manager. Countdown display does not decide eligibility. No push. Phase 3A and 3B components stay.

Not implemented. Visual language stays the Phase 3A/3B lead workspace: existing cards, tables, badges, light theme, and dark theme. No new design system.

## Metrics

Counts are assignment episodes. A lead with three historical episodes contributes three history rows and one current row. The summary must not count those as three leads.

| Metric | Meaning |
|--------|---------|
| Working minutes elapsed | Minutes inside the snapshot between `started_at` and `min(serverNow, stopped_at, escalated_at, due_at)` |
| Remaining | 30 minus elapsed, never below 0, and 0 outside working hours while waiting |
| Assignment age | `serverNow - started_at`, including non-working time. Labeled as elapsed clock time, not as the SLA |
| Approaching deadline | Active and remaining working minutes are 10 or fewer |

## Manager escalation centre

Route proposal: `/escalations`, visible to `manager` and `admin`. Agents do not get this page.

Sections, all server-filtered:

- Waiting for working hours
- Pending contact
- Approaching deadline
- Escalated
- Resolved after a later attempt
- Eligible current assignments
- Verified attempts that stopped a timer

Each row shows owner, project, source, episode id (for support, not as the title), assignment age, working minutes elapsed, remaining working minutes, escalation time, and contact time. Filters: owner, project, source, state. Sort: due time, remaining minutes, escalation time. Pagination as in the API. The lead name links to the existing lead detail when `canViewLead` already allows it.

Executive breakdown groups by assignee. It is a count of episodes.

Data freshness: the page shows `serverNow` and refetches on focus. It does not invent a local deadline.

A separate "existing unattended leads" review, for assignments that predate activation and have no start timestamp, is not included. It needs its own approval. This centre shows only stored episode rows.

## Executive web

On the existing lead detail follow-up panel, when the caller is the assignee or can already view the lead:

- Remaining working minutes, or "Paused outside working hours"
- "Contact attempt recorded" when stopped before escalation
- "Escalated" when `escalated_at` is set
- Existing next-action and exception lines stay

The countdown is text plus a progress display derived from server fields. It is not a local 30-minute timer.

## Mobile

`LeadDetailScreen` gains the same labels from `GET /api/leads/:id/assignment-escalation`.

| State | UI |
|-------|----|
| Loading | Existing skeleton pattern |
| Error | Existing retry. Do not show a zero countdown |
| Offline / stale | Last payload plus "Updated at {serverNow}". No local expiry decision |
| Waiting | Paused copy |
| Active | Remaining working minutes |
| Stopped | Attempt recorded |
| Escalated | Escalated copy |

Managers see an escalation item in the existing `NotificationsScreen` because the row is a normal notification with push suppressed. Tapping it opens the lead the user is already allowed to open. No new push channel.

The phone does not run a second policy. If the server and the painted countdown disagree, the next successful response replaces the paint.
