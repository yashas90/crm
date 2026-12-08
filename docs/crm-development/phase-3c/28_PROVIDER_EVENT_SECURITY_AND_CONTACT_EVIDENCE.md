# Provider event security and contact evidence

## Trust

| Source | Class |
|--------|-------|
| Authenticated executive | Trusted for who requested the action. Not trusted for the episode, the numbers, or the outcome |
| Web and mobile clients | Untrusted for verification. They may display server fields |
| Android call log | Operational input to Domain A. `null` is not a call. Device attestation would not prove a specific call either |
| Server session | Trusted for authorization and for the episode copied at creation. Not proof that a call occurred |
| Provider HTTP response | Conditionally trusted as "queued" or "unknown" after TLS and the account credentials. Not proof of a customer attempt |
| Provider callback | Untrusted as contact evidence. Voice HMAC is not in the voice docs. IP allowlists are not published on the page |
| Authenticated `GET` of `Call.Sid` | Trusted to describe that call when the account, From, and To match the session |
| `Call.Sid` | Correlation only after that GET |
| Customer-leg status on that GET | Trusted for eligibility under the matrix below |
| Inbox `received_at` | Untrusted callback arrival time. It is kept and is not the verified contact receipt. Matching account, From, To, `CallSid`, and status does not authenticate the earlier POST |
| Database commit | Trusted as durability |
| Escalation job | Trusted to apply the stored receipt to the stored episode. It does not invent evidence |

The client cannot supply verified status, receipt time, organization, actor, episode, or customer-leg eligibility.

## Eligibility

Eligible only when the authenticated read matches the session and leg 2 was actually attempted.

| Evidence on the customer leg | Eligible |
|------------------------------|----------|
| `completed` and `AnsweredBy` human, or `AnsweredBy` absent while leg 2 is `completed` and sandbox has shown that means a connected customer | Answered, after sandbox confirms the absent-`AnsweredBy` case. Until then, `completed` without `AnsweredBy` human is pending, not eligible |
| Leg status `no-answer` | Genuine no-answer |
| Leg status `busy` | Genuine busy |
| Leg status `failed` | No. Technical |
| Leg status `null` / not attempted | No |
| Overall `completed` or `no-answer` without a leg-2 status | No |
| Leg 1 answered and leg 2 not attempted | No |
| `AnsweredBy` machine or not sure | No. Voicemail and ambiguous detection stay ineligible |
| Leg status `canceled` | No. The docs do not define this as customer rejection |
| A status named rejected | Not documented. Ineligible |
| Session row, HTTP 200, client outcome, manual log, missing call log, incoming miss | No |
| Duplicate inbox row | No additional evidence |
| Another episode, another actor, another organization | No |

## Receipt

`contact_receipt_at` is the first time an authenticated read returns a qualifying customer-leg outcome for that session. It is `clock_timestamp()` at that persistence, and a later read does not replace it. Inbox `received_at`, provider `DateUpdated`, and client times stay separate and do not backdate it. The decision table is `37_TRUSTED_RECEIPT_TIMESTAMP_CORRECTION.md`.

Proposed comparison, not approved: receipt strictly before `due_at` is timely; receipt equal to or after `due_at` is late. Equality needs an explicit management confirmation before implementation. If a notification already exists and the receipt is timely, the classification becomes `timely_processed_late` and the notification stays.

## Callback handling

The HTTP handler authenticates nothing from the body. It limits the body size, stores the raw payload and a fingerprint, and returns after the insert. Unique `(provider, account, call_sid, fingerprint)` makes a retry insert zero rows and preserves the first `received_at`. Processing runs afterward, without holding the request's transaction open across the GET. Secrets are not logged. Payloads are restricted to the escalation reviewers and administrators. Rotation of the API token does not rewrite historical rows.

Out-of-order events do not change a stored customer-leg outcome to a weaker one. A terminal authenticated read wins. A second read with the same status is a duplicate.
