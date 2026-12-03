# Lead workspace

The workspace already queries `GET /api/leads` with page, search, `leadStatus`, owner scope, team scope, project, source, date range, follow-up window, and sort. Counts come from `getStageCounts` and scope counts on the same authorization scope as the list.

| Metric | Source | Boundary | Rule |
|--------|--------|----------|------|
| Accessible total | List `total` for the caller's scope | Current filters | Agents are limited to assigned leads before the count |
| New | Stage count `new` | `lead_status = new` inside the same scope | Not a new status |
| Active | Stage count `active` | Open statuses except untouched `new`, unless the unassigned bucket uses the open pipeline | Existing SQL in `getStageCounts` |
| Qualified | A `lead_status=qualified` filter, not a separate invented count | Current filters | Use the status filter rather than a new metric |
| Follow-ups due | Pending and scheduled stage counts, and `GET /api/leads/followups/upcoming` | `nextFollowupAt` | Today uses the service's existing Asia/Kolkata day |
| Overdue | Stage count `overdue` | `nextFollowupAt` before now | Existing SQL |
| Scheduled site visits | Not a lead-list count | Site-visit records | Not shown as zero on the lead list |

The 30-minute escalation is not a metric.

Empty, error, and retry states already exist on the list. Tab counts can fail while the table still loads, and the page offers retry.
