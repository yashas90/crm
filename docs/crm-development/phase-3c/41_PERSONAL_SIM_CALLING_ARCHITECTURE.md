# Personal SIM calling architecture

Recorded 8 December 2026. Documentation only. No call was placed. No provider account was created. No schema or application file was changed.

Management clarified the primary calling workflow. Sales executives call customers from their own mobile numbers and existing SIM cards. The customer hears the executive's personal number, subject to the carrier's caller-ID behavior. Exotel, Twilio, other cloud telephony, virtual numbers, and a company caller ID are not required for this workflow.

This supersedes the provider-based portion of D-3C-08 and the Exotel trial protocol in `35_PROVIDER_VERIFICATION_PROTOCOL.md` as the primary architecture. Those documents stay as historical evidence. D-3C-01 through D-3C-07 are unchanged. D-3C-09, D-3C-10, and D-3C-11 stay pending. The contact standard in D-3C-02 is not silently relaxed.

## What already exists

The mobile app opens the system dialer with a `tel:` URL (`apps/mobile/src/lib/phoneActions.ts`). Android package visibility for `ACTION_DIAL` is declared in `plugins/withAndroidDialerQueries.js`. After the executive returns, `useAutoDialerCallLog` reads Android talk time and posts `POST /api/calls/log` with `source: "mobile-auto"`. That row is operational history in `call_records`. It is not an escalation receipt.

Opening the dialer is not a completed call. Creating a future server session is not a completed call. A missing call-log row must not be stored as `no_answer`. The current `classifyNativeTalk(null)` path does that. The redesign does not keep that classification for new evidence. The existing operational log stays until a later, separate implementation.

## Workflow

1. The executive opens a lead they are allowed to call.
2. They choose Call Customer.
3. The API checks organization, role, and lead ownership with the same rule as `canEditLead` on `POST /api/calls/log`.
4. The server inserts an authorized call session. The session stores the organization, lead, executive, `leads.assignment_episode_id` as it is at insert time, the destination number from the lead row, a server id, the server clock, and an expiry. It may store a device install id the app already has. It does not resolve an escalation.
5. The phone launches the existing native dialer. The executive confirms the call on the personal SIM. The app does not place the call in the background.
6. The app reads only the call-log row that can be tied to that session, and only after `READ_CALL_LOG` is granted.
7. The server accepts the row only when it matches that session, is outgoing, and is not a duplicate. An ambiguous or missing row stays unmatched.
8. The executive then picks a disposition and, where Phase 3B already requires it, the next action.
9. `call_records` remains the operational history. Escalation resolution stays fail-closed until management approves a device-evidence standard. See `44_DEVICE_EVIDENCE_TRUST_MODEL.md`.

## What this does not do

- It does not make PropNinja the default phone app.
- It does not upload the executive's unrelated personal calls. The current `syncOsCallLogMetadata` path does upload recent device rows to `POST /api/locations/call-logs/bulk`. That path is outside this workflow and must not be extended. A later change has to filter it. This document does not make that change.
- It does not count ringing as talk time. `packages/types/src/callMetrics.ts` already treats talk time as connected duration. Default minimum measurable talk is 3 seconds. That definition is not changed.
- It does not feed device rows into TCF or incentives. D-3C-11 still keeps those stores separate.
- It does not replace the three-day SLA, round-robin, duplicate rules, or Phase 3B follow-up enforcement.

## Incoming calls

A later filter may notice an incoming or missed device row only when the number matches a lead the executive may open. Several leads with the same number stay an ambiguous list. The executive can open the lead and call back through the same SIM flow. Incoming and missed rows do not stop the outbound first-contact timer. Personal numbers that match no authorized lead are not uploaded.

## Workspaces

These screens are not built here. The mobile calling workspace shows today's assigned leads, the priority queue, new leads, overdue first contacts, pending callbacks, Call Customer, operational history, disposition, follow-up, an evidence badge that can say missing or unmatched, and the existing daily and monthly figures. The manager workspace shows each executive's operational activity, pending first contacts, device-evidence status where a row exists, unverified calls, missed CRM callbacks, follow-up compliance, escalation history, and the lead only when current visibility allows it. Connected-call counts appear only for rows the existing metrics already classify. They are not relabeled as verified. Light and dark theme stay as they are.

## Escalation

Mode A remains strict independently verified contact evidence. Device call logs are not Mode A. Mode B, device-correlated evidence, is described in `44_DEVICE_EVIDENCE_TRUST_MODEL.md` and is not approved. An old episode's evidence must never close a later episode's timer. The session copies the episode id once and does not follow the lead onto a new episode.
