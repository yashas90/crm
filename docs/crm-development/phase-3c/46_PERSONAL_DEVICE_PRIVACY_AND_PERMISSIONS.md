# Personal device privacy and permissions

Executives use personal phones and personal SIMs. PropNinja must not become a general phone monitor.

## Minimum permissions for the primary workflow

| Permission | Needed for personal SIM calling |
| --- | --- |
| None for `ACTION_DIAL` | Enough to open the dialer. This is the required baseline |
| `READ_CALL_LOG` | Only if management approves device evidence and distribution review allows it. Not required to place the call |
| `CALL_PHONE` | Not required. Not recommended |
| `READ_PHONE_STATE` | Not required for `ACTION_DIAL` |
| `READ_PHONE_NUMBERS` | Not required. The design does not read the SIM number |
| `READ_CONTACTS` | Not used. Do not add it |
| SMS permissions | Not used. Do not add them |

The current runtime prompt says call-log access is required to use the app. That copy is broader than this design. A later implementation should separate "you can dial without call log" from "call log is optional evidence." This document does not change the prompt.

## Data rules

- Match and upload only rows whose number equals a lead the executive is allowed to see, or the destination on a server session they created.
- Do not upload the rest of the call log, the contact list, SMS, or unrelated phone state.
- The current bulk sync in `apps/mobile/src/lib/callLogSync.ts` sends recent device rows without that filter, into `agent_call_logs`. That conflicts with this rule. It stays in the product until a later change. New calling work must not add another unfiltered upload.
- Managers see operational CRM call rows and, if Mode B is later approved, the match result for assigned leads. They do not get a raw personal call-log browser.
- Evidence payloads use TLS to the existing API. They do not include audio.
- Retention of any new evidence follows a written policy. Employee offboarding revokes the session, stops new uploads, and deletes or detaches device evidence according to that policy. The policy needs legal review before build.
- Revoking `READ_CALL_LOG` leaves dialing intact and sets new attempts to `evidence_missing`.
- Replacing the phone creates a new install id. Old call-log ids are not reused.

## Legal review, not a compliance claim

Indian employment and privacy review is required before call-log collection is turned on for personal devices. Points for counsel: employee notice and consent, purpose limitation, the Digital Personal Data Protection Act where it applies to employee and customer numbers, whether a personal SIM call is the employee's communication, recording (not part of this phase), retention, and what a manager may see. This file is not legal approval and not a certification.

No covert tracking is in this design. The executive confirms the call in the system dialer.
