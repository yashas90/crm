# API contract proposal

Not implemented. Clients must not supply the episode, deadline, actor, organization, manager, classification, or receipt time. There is no endpoint to mark a lead contacted. A session id, if sent later, is loaded from `call_attempt_sessions` and cannot be verified by today's `POST /api/calls/log`.

Not implemented. Existing SLA routes stay. Clients do not send timer values, episode ids, contact timestamps, actor ids, organization ids, or manager choices. The server copies those from locked rows and `clock_timestamp()`.

## Existing endpoints that stay

| Method | Path | Role |
|--------|------|------|
| GET | `/api/sla/config` | Inactivity thresholds |
| GET | `/api/sla/summary` | Inactivity counts |
| GET | `/api/sla/breached` | Inactivity list |
| GET | `/api/notifications` | Current user's inbox |
| POST | `/api/notifications/mark-read` | Current user's rows |

## Additive routes

All require the existing session. Agents see only their assignments. Managers see episodes whose assignee they are allowed to see today, plus episodes where they are `escalation_manager_id`. Administrators see the organization. Another organization id in the query is ignored because the API is single-tenant.

| Method | Path | Body / query | Response |
|--------|------|--------------|----------|
| GET | `/api/leads/:id/assignment-escalation` | — | Current episode, or null when the lead has no timer row. Includes `assignmentEpisodeId`, `state`, `startedAt`, `dueAt`, `serverNow`, `workingMinutesElapsed`, `workingMinutesRemaining`, `stoppedAt`, `escalatedAt` |
| GET | `/api/escalations` | `state`, `assigneeId`, `projectId`, `source`, `page`, `pageSize`, `sort` | Page of episodes. Default sort `due_at`, then episode id. `pageSize` max 100 |
| GET | `/api/escalations/summary` | Same filters without page | Counts by derived state. Episodes, not distinct leads |
| GET | `/api/escalations/:episodeId` | — | One episode, contact stamp, manager id, notification id. 404 when the caller cannot see the lead |

`state` is one of `waiting`, `active`, `stopped`, `escalated`, `resolved`.

Errors use the existing `{ ok: false, error: { code, message } }` shape.

| Code | When |
|------|------|
| 401 | No session |
| 403 | Lead is outside the caller's scope |
| 404 | Unknown lead or episode in scope |
| 422 | `ESCALATION_DISABLED` when a write is attempted while the flag is off. These GETs still return stored rows |

No new write route for "I contacted them" is proposed. A contact attempt is the existing call-record insert, which would also stop the timer inside that transaction after approval.

`serverNow` is `clock_timestamp()` on the read. Countdown math on the client subtracts that from `dueAt` only as a display. The next fetch wins.

Pagination is `page` and `pageSize` with a stable order so a row does not jump pages when its position is tied. The tie-break is `assignment_episode_id`.

Backward compatibility: new paths only. Existing lead payloads gain no required field. An optional `assignmentEscalation` object may be added later to lead detail. Old clients ignore it.
