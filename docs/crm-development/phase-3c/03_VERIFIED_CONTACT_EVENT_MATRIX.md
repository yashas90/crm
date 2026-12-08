# Verified contact event matrix

No contact table stores `assignment_episode_id`. A row cannot, by itself, prove which A to B to A episode it belongs to. The proposed stop rule is: the server receipt time falls inside the episode window, the actor is the assignee copied on that episode, and the lead id matches. Client `started_at` is not the clock.

This matrix is a proposal for management. It is not an approval. The list in `phase-3/09_PHASE_3C_ESCALATION_POLICY_PROPOSAL.md` is also not an approval.

| Source | File / table | Lead | Actor | Event time | Server receipt | Episode | Strength | Stops timer |
|--------|--------------|------|-------|------------|----------------|---------|----------|-------------|
| CRM call row | `call_records` in `packages/db/src/schema/index.ts`. Writers live under the call routes that insert this table | `lead_id` nullable | `user_id` not null | `started_at` supplied by the client | `created_at` default `now()` | None | Medium when `lead_id` is set. `source` includes `web-manual` and `mobile-manual`, so the row can be typed in. Status is `completed`, `missed`, `rejected`, or `failed` | Candidate only. Recommended if `lead_id` matches, `user_id` is the episode assignee, and `created_at` is inside the episode. Unsuccessful statuses stay a decision |
| Device dialer sync | `agent_call_logs`. Unique `(user_id, event_id)` | None | `user_id` | `call_start_time` from the device | `created_at` | None | Weak for a lead. Calling reports match a phone to a lead later and exclude personal traffic | No. Do not treat a button tap or an unmatched device row as an attempt |
| Calling-data pool | `contact_call_logs`. Outcome check includes `no_answer`, `busy`, `interested`, and others | `lead_id` nullable. Often the call happens before the lead exists | `agent_id` | `called_at` default `now()` | Same default | None | Pool disposition, not an assignment-episode attempt | No, unless a later approved rule says a post-assignment row with this lead and this agent counts |
| Lead activity `call` | `lead_activities.type = 'call'`. `created_at` default `now()`. `user_id` nullable. Metadata is JSON | `lead_id` | Optional | Metadata may contain a client time | `created_at` | None | Can be entered without a `call_records` row | No. Use the call row when both exist so the activity does not double-count |
| Note, meeting, task, follow-up activity | `lead_activities` | `lead_id` | Optional | `created_at` | `created_at` | None | Not a call attempt | No |
| Status change | `lead_activities.type = 'status_change'` and `leads.lead_status` | `lead_id` | Optional | `created_at` | `created_at` | None | Proves a status edit | No. The old proposal suggested leaving `new`. That sentence is not approved |
| Site visit | `site_visits` | `lead_id` | `agent_id` | `scheduled_at` / status | `created_at` | None | A visit is a Phase 3B next action, not this timer | No, unless management adds it |
| WhatsApp | `whatsapp_messages.sent_at` default `now()` | `lead_id` | `sent_by` | `sent_at` | `sent_at` | None | Outbound template. Not a verified attempt by itself | No |
| Email | `email_logs.sent_at` | `lead_id` nullable | `sent_by` | `sent_at` | `sent_at` | None | Outbound mail | No |
| SMS | No SMS table in `packages/db/src/schema/index.ts` | — | — | — | — | — | Absent | No |
| `leads.last_contacted_at` | Column on `leads` | The lead | Unknown on the column | Unknown | Unknown | None | A denormalized stamp. Several readers use it for inactivity | No. Do not stop on this column |

## Classification of an event

| Class | Treatment |
|-------|-----------|
| Successful contact | A `call_records` row with status `completed`, if management accepts that status |
| Verified unsuccessful attempt | `missed`, `rejected`, `failed` on `call_records`. Recommended as a stop only after an explicit yes |
| Unverified manual action | Note, status change, dialer tap, activity without a call row |
| Duplicate | Same `call_records.id` applied twice. The episode row stores one `contact_event_id` |
| Delayed | Server `created_at` after `escalated_at`. Keep the escalation. Set the stop fields. Do not delete history |
| Previous owner | `user_id` is not the episode assignee |
| Previous episode | Server receipt before `started_at`, or after the episode was replaced |
| After reassignment | Applies only to the new episode when receipt, lead, and new assignee match |

A to B to A needs the episode window because none of these tables store the UUID. Matching "latest owner" would attach B's call to the second A episode if it arrives late. The proposed rule refuses that.

Talk-time formulas are unchanged. No Exotel integration is proposed.
