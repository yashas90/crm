# Hybrid calling architecture

Superseded on 8 December 2026 as the primary path. Personal SIM calling is `41_PERSONAL_SIM_CALLING_ARCHITECTURE.md`. This file stays as the historical hybrid record.

D-3C-08, approved 2026-12-08. The existing native and manual calling system stays. A separate channel may later prove a customer-facing attempt for the 30-minute escalation timer. Exotel is the preferred candidate for evaluation. Account connection, a commercial commitment, and production integration are not authorized. The domain split does not depend on Exotel.

## Domains

```mermaid
flowchart LR
  exec[Executive]
  subgraph domainA [Domain A operational calling]
    log["POST /api/calls/log"]
    records[call_records]
    metrics[Talk-time TCF incentives reports]
  end
  subgraph domainB [Domain B verified contact]
    session[call_attempt_sessions]
    inbox[telephony_provider_events]
    evidence[verified_contact_evidence]
    adapter[Provider adapter]
  end
  subgraph domainC [Domain C escalation]
    timer[lead_assignment_escalations]
    note[notifications]
  end
  exec --> log --> records --> metrics
  exec --> session
  session --> adapter
  adapter --> inbox
  inbox --> evidence
  evidence --> timer
  timer --> note
```

Domain A is the source of truth for operational call history and current performance metrics. Domain B is the source of truth for whether a provider event is a verified customer-facing attempt, and for which assignment episode that attempt belongs to. Domain C is the source of truth for the deadline, the manager recipient, and the internal notification. Leads, users, and `leads.assignment_episode_id` stay the only lead, person, and episode identities. This is not a second CRM and it does not touch the property marketplace.

## Workflow

1. The executive opens a lead they are allowed to edit and chooses the verified action, which is separate from the existing dialer.
2. The API authenticates the user and checks the existing lead edit permission and current ownership.
3. A short transaction locks the schedule row `FOR SHARE`, then the lead `FOR UPDATE`. It copies the episode, the lead phone, and `users.phone`. A missing user phone refuses the action. The client cannot supply the episode, the numbers, or a verified result.
4. The transaction inserts `call_attempt_sessions` in state `authorized`, with `expires_at` 60 seconds after `clock_timestamp()`, and commits. Sixty seconds is a technical default, not a new business rule.
5. Only after that commit does a worker call the provider. The database transaction is not held during the network call.
6. The provider response `Call.Sid` is stored in a second short transaction. HTTP 200 means the provider queued a call. It is not contact evidence.
7. Callbacks are stored in the inbox and are not trusted by themselves. An authenticated retrieval of that `Call.Sid` must show the same account, the session's From and To, and a customer-leg status.
8. One `verified_contact_evidence` row may then resolve the escalation row for the session's episode.

Session creation and provider acceptance do not stop the timer. `POST /api/calls/log` does not stop it either.

## Reassignment before dispatch

The session stores E1. If the lead moves before the dispatch claim, the dispatch transaction locks the lead and the session. When the current episode or owner differs, the session becomes `superseded` and the provider is not called. A superseded session cannot be reused to dial.

If the dispatch claim (`dispatching`) commits first, that one provider call may finish. Its evidence stays on E1. Reassignment does not start a second call and does not move the evidence to E3.

## What this document does not authorize

No Exotel account, no credentials, no live API call, no migration, and no change to `classifyNativeTalk`. A missing Android call-log read that becomes `no_answer` remains operational history only.
