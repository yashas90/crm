# Trusted receipt timestamp correction

The earlier proposal adopted an inbox `received_at` after a later authenticated GET matched account, From, To, `CallSid`, and status. That is withdrawn.

A forged callback can be stored before `due_at` with a fabricated terminal status. A later GET can then show a genuine qualifying outcome that actually became true only after `due_at`. Matching fields do not prove the earlier POST was authentic, or that the qualifying outcome existed at the earlier time. An early nonterminal callback, a replay, a reordered callback, and a callback that arrives before `Call.Sid` is stored have the same problem.

## Model

| Clock | Meaning |
|-------|---------|
| `telephony_provider_events.received_at` | First local insert of that untrusted callback fingerprint. Never the escalation receipt |
| Provider `DateUpdated` or `StartTime` | Provider text. Not the receipt |
| Client time | Not the receipt |
| `verified_contact_evidence.contact_receipt_at` | `clock_timestamp()` when the first authenticated read that meets the eligibility rules is stored |
| `contact_processed_at` | Later escalation-lock time. Does not replace the receipt |

The receipt is written once. A duplicate GET does not move it. If the first authenticated read is not yet qualifying, it does not set the receipt. The first later read that is qualifying does.

## Decision table

| Situation | Receipt | Timer |
|-----------|---------|-------|
| Forged callback before `due_at`, genuine qualifying GET after `due_at` | GET time. Late if D-3C-09 is later confirmed as proposed | Not stopped by the callback |
| Qualifying outcome exists only after `due_at` | GET time | Not timely |
| Early callback is nonterminal, later GET qualifies | GET time | Callback ignored |
| Replayed callback | No new receipt | No second evidence row |
| Out-of-order callback | GET time of the first qualifying authenticated read | Inbox order ignored |
| Callback body fabricates `completed` and the GET shows leg 2 `null` or `failed` | No receipt | Not eligible |
| Callback before the connect response is stored | Inbox only | No binding and no receipt until an authenticated read is tied to the session by a correlation value, not by the callback |
| GET returns a different status or leg result than the callback | GET result. No backdate | Eligibility follows the GET |
| Second callback after a receipt exists | Ignored for timing | One evidence row |

D-3C-09, whether equality with `due_at` is late, is still pending. This correction does not confirm it. D-3C-05 still keeps an escalation notification if a timely receipt is processed later. Timely means the authenticated receipt, not the callback.
