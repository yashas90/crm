# Calling correctness and privacy remediation

No source change in this phase.

| Current | Behavior | Proposed | Tests | Migration |
|---------|----------|----------|-------|-----------|
| `phoneActions.dialPhoneNumber` | `tel:` after the user taps. Refuses a masked number | Keep. Launch only after the server session commits | Dial does not insert `call_records` | None |
| `CallLogModule.getLastCallDuration` | Returns a number or null. Skips missed and rejected. Can match any other type, including incoming | Return `_ID`, number, type, date, duration, and phone account. Evidence path keeps `OUTGOING` only | Incoming and unknown type rejected | None until the app ships |
| `classifyNativeTalk(null)` | Outcome `no_answer`, duration 0, and `useAutoDialerCallLog` posts it | Missing permission, missing module, read error, and no row stay unverified. No `no_answer` and no duration | Null does not call `POST /api/calls/log` | None |
| `classifyNativeTalk(0)` | `no_answer` with talk-only true | An outgoing row with duration 0 is stored as unspecified. It is not no-answer and it does not stop the timer | Zero row does not set escalation contact | Evidence table |
| `POST /api/calls/log` and `callService.logCall` | Client outcome becomes `call_records`. Status check is `completed`, `missed`, `rejected`, `failed`. Outcomes include `answered`, `no_answer`, `busy`, `left_voicemail` | Manual disposition still uses this route and stays Level 0. It must carry the session id when one exists so a second row is not inserted. It does not stop the timer | Two submits, one row | Nullable `call_attempt_session_id` |
| `syncOsCallLogMetadata` | Uploads every recent device row to `POST /api/locations/call-logs/bulk` | On-device filter to the open session destination. Server drops any item that is not that destination. Unmatched personal numbers are not written | Personal number absent from `agent_call_logs` | No historical delete |
| `agent_call_logs` | `user_id` cascades on user delete. `purgeExpiredTracking` deletes by age. No lead id | Not the escalation store. New evidence does not go here | Reports that read it stay on old rows only | None |
| `hasCallLogPermission` when the module is missing | Returns true so login is not blocked | Keep login unblocked. Evidence status is unavailable, not granted | Expo Go and iOS show unverified | None |

`call_records` has no status for unknown. The candidate does not add one. A zero-duration or missing read does not insert `call_records`. A later manual disposition inserts one Level 0 row with an existing outcome. A positive-duration match inserts one row through the existing mapper: duration of at least `MIN_TALK_SECONDS` (3) can be `completed` / `answered`; 1 or 2 seconds stays a non-conversation under `answeredCallFilter` and still counts as a positive device duration for the timer. That split does not change the 3-second formula.

Old bulk clients still send personal numbers until they are cut off. The server must stop writing those rows before the new app is required. Transmission stops only when the bulk route rejects clients below the next released version. That version number is the release's version, not a schema value. Historical rows already stored need a separate retention decision. This plan does not delete them.
