# Hybrid calling API and UI contracts

Not implemented. Clients do not send the episode, the deadline, the actor, the organization, the manager, the receipt time, or a verified outcome.

| Method and path | Permission | Behavior |
|-----------------|------------|----------|
| `POST /api/leads/:id/verified-calls` | Existing lead edit, and the caller must be the current owner | Locks, inserts an `authorized` session, returns the session id and `expires_at`. Does not call the provider inside the request transaction |
| `GET /api/leads/:id/escalation` | Lead visibility the caller already has | Server time, `dueAt`, remaining working minutes, whether the Kolkata clock is inside the snapshot, dispatch state, and verified outcome. No client countdown is authoritative |
| `GET /api/escalations` | Admin, or the manager who is the reporting or general manager of the assignee | Paginated episodes. Filters: state, assignee. Sort: `due_at`, then episode id |
| Provider callback | None from the CRM user | Body is stored. It is not an authenticated CRM action and it does not resolve a timer |

There is no route that marks a lead contacted.

The existing call button stays. The verified action is a second control labeled as verified calling. The panel shows, from the server: native or manual call, verified call requested, in progress, verified attempt, unverified operational call, technical failure, verification pending, and unknown dispatch. An unverified call must not be labeled as having stopped the timer. Managers see countdown, due, escalated, verified contact, late contact, missing-manager review, history, and a lead link they are already allowed to open. Mobile uses the same fields, the existing inbox, and an offline or stale label. It does not verify locally and it does not run its own timer. Light and dark themes stay. Phase 3A and 3B components stay.
