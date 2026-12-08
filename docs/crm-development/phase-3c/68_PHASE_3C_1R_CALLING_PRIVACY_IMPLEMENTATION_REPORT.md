# Phase 3C.1R calling privacy implementation

Classification: **PHASE 3C.1R REMEDIATION COMPLETE — LOCAL ACCEPTANCE REQUIRED**

This is not production acceptance. Migration 0074 was not created. The schema candidate in `60_EXACT_PERSONAL_SIM_SCHEMA_APPROVAL_CANDIDATE.md` was not modified. This batch did not find a correction that requires a schema change.

Starting commit: `e235eb89558c56443146342a68e97810d1e49a56` on `phase-3c-lead-escalation`.
Branch: `phase-3c-1r-calling-privacy-remediation`.

## What changed

Missing, denied, failed, unmatched, and ambiguous call-log reads stay unverified. They do not insert `call_records` and they are not labeled `no_answer`. A zero-duration outgoing row is also unverified for automatic logging. The public Android call log does not have a separate technical-failure type. A thrown read is `read_failed`. A zero-duration outgoing row is not relabeled as airplane mode, busy, or rejection.

`matchOutgoingCall` keeps a row only when its type is `Calls.OUTGOING_TYPE`. Incoming, missed, rejected, and unknown types do not match. More than one outgoing match in the 80-row scan is `ambiguous`. The number match is exact digits, or an Indian 10-digit number against `91` plus those digits. A non-91 international number does not match on its last 10 digits. `callPhoneKey` and lead duplicate rules were not changed.

A single outgoing row with duration greater than 0 still uses `outcomeFromTalkSeconds`. Duration of at least 3 seconds is `answered`. One or two seconds is `no_answer` under the existing `MIN_TALK_SECONDS` rule. That row is a measured duration, not a missing log. This batch does not resolve an escalation timer and does not claim the customer answered.

`syncOsCallLogMetadata` does not read or upload call history. App resume and tracking startup still call it, and the function returns `disabled` with `uploaded: 0`. It removes only `propninja_call_log_sync_cursor_ms`. There was no separate offline payload queue. `getRecentCalls` returns an empty list and does not query the phone. The targeted outgoing lookup remains.

`POST /api/locations/call-logs/bulk` still requires the existing auth, body size, and rate-limit path. After validation it returns HTTP 200 `{ inserted: 0, duplicates: 0, skipped: items.length }`. It does not write `agent_call_logs` or `last_call_log_sync_at`. A version header is ignored. The route does not log the body. Historical rows are not modified.

The dial-pad post-call sheet opens only for a positive outgoing duration. An unverified read does not submit a fabricated outcome. Manual logging through the existing call form is unchanged. `tel:` dialing is unchanged. `CALL_PHONE` was not added.

## Legacy clients

Older installed apps still contain the upload code. The bulk path is exempt from the version gate, so they still transmit. HTTP 200 matches the client rule that a 2xx response advances the cursor, which avoids retrying one batch forever. Later windows are transmitted and discarded. Login, leads, manual dispositions, and a positive-duration automatic log still work. Reports that read new `agent_call_logs` rows stop growing. That is discontinued input, not a genuine zero. Formulas were not edited. `incentiveMath` does not read call rows, so this privacy change does not change incentive eligibility math. No financial conflict was found.

## Verification

Passed:

- `pnpm --filter @propninja/mobile test -- callOutcomeFromTalk crmPhoneMatch callLogNative callLogSync callLogPluginContract useAutoDialerCallLog` — 6 files, 35 tests.
- `pnpm --filter @propninja/mobile test -- locationTracking followUpLocalReminders` — 2 files, 17 tests.
- `pnpm --filter @propninja/api test -- locationRoutes combinedCallStats incentiveMath followUp.test callFollowUpTask` — 6 files, 52 tests.
- `pnpm --filter @propninja/api test -- authSecurity leaderboardRank dailyFollowUpJob followUpReminderJob` — 4 files, 17 tests.
- `pnpm --filter @propninja/api exec tsc --noEmit`
- `pnpm --filter @propninja/mobile exec tsc --noEmit`
- `pnpm exec biome check` on the 16 edited source and test files.
- `git diff --check` reported no whitespace errors.

Not executed: full `pnpm test`, physical Android, Expo Go native call log, EAS, the PostgreSQL race matrix, and any database on ports 5432 or 5433. JavaScript mocks do not prove OEM call types.

No dedicated TCF formula unit test exists in this repo. TCF source was not edited. Phase 3B follow-up unit tests above passed. The Phase 3B PostgreSQL suites were not started.

## Still open

Physical device proof, Play `READ_CALL_LOG` eligibility, historical `agent_call_logs` retention, iOS evidence, and migration 0074 approval. Escalation, sessions, and device-evidence persistence are not in this batch.
