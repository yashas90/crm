# Phase 3C.1R conditional local acceptance

Classification: **PHASE 3C.1R CONDITIONALLY ACCEPTED — EXACT MIGRATION REVIEW HANDOFF READY**

Acceptance status: **CONDITIONALLY ACCEPTED — LOCAL DEVELOPMENT ONLY**. This is not production acceptance. Migration 0074 is not approved.

Verified baseline:

- Branch `phase-3c-1r-calling-privacy-remediation`.
- HEAD `d3466071b3b4fd33deb39f559c805b55aa503b2c`.
- Implementation `2bb238d`. Documentation `d346607`.
- Both descend from `e235eb89558c56443146342a68e97810d1e49a56` and from Phase 3B `f9b4c65c2c50e0b6db280627f692dcf7c5ce33ab`.
- Working tree was clean at verification.
- The implementation diff is the calling-classification, phone-match, sync, dial-pad, bulk-route, and targeted test files. It does not touch `packages/db`.
- Journal idx 73 remains `0073_lead_follow_up_exceptions`. No migration 0074 file exists.

Acceptance covers the reported local work only: missing call-log reads stay unverified, native matching is outgoing-only, Indian and international number matching, broad personal call-log sync disabled, the bulk route discards rows, manual and personal SIM calling remain, metric and incentive formulas were not edited, and the reported unit, TypeScript, and targeted lint checks. Unexecuted tests are not accepted as passed.

Still outstanding, and not accepted:

- Physical Android runtime, dual-SIM, OEM call-log behavior, and native permission denial or revocation.
- Phase 3B PostgreSQL regression after this remediation.
- Dedicated TCF regression coverage.
- Full monorepo regression.
- Public Play versus enterprise distribution.
- Replacement of old mobile clients. The bulk route discards submitted rows. Older installed applications still transmit them.
- Request logging and infrastructure privacy verification beyond the route unit test.
- Historical `agent_call_logs` retention.
- The existing production release blockers.

D-3C-01 through D-3C-13 stay approved. Personal SIM stays the primary path. Only a correlated outgoing Android row with duration greater than 0 can eventually stop the timer. Zero duration does not. A known technical failure is ineligible at any duration. `MIN_TALK_SECONDS` stays 3. No iOS exemption was added.

## Schema handoff

The candidate is the file `60_EXACT_PERSONAL_SIM_SCHEMA_APPROVAL_CANDIDATE.md` as stored in commit `e235eb89558c56443146342a68e97810d1e49a56`. It was not modified in 3C.1R. SHA-256 `a491bfdb0eb440bd26410316da30f057d69b26d170d457aea4ac8589015793ec`. Later documentation commits replaced that file. The current candidate is the file in the branch head, not this historical hash.

## Legacy deduplication

`55_OPERATIONAL_CALL_RECORD_INTEGRATION.md` says the server sets `call_attempt_session_id` when a manual log arrives while exactly one session is `authorized` for that actor, lead, and destination, and that an old client is attached while one session is open for that destination.

That inference is not safe. One open session shows that a dial was authorized. It does not prove the legacy submission is that telephone call. The same person can log a different disposition for the same lead and number while the session is still open. Attaching that row would occupy the one session slot.

The candidate already supports the safe rule. `call_attempt_session_id` is nullable. The unique index applies only when it is set. `call_records_session_identity()` checks organization, lead, actor, and destination only after an id is present.

Before 3C.2C, the service must require the issued session id on an evidence-aware `POST /api/calls/log`. If the id is absent, the row stays Level 0 even when one session is open. The server must not search for a unique open session and fill the id. No schema change is required. A Level 0 row and a later session row may both remain. The existing two-second duplicate filter is not identity and must not attach them. This correction is not implemented, and the candidate was not edited.
