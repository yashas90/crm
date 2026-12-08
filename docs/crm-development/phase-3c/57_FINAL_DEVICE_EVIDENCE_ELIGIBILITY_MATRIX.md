# Device evidence eligibility

Mode B is approved for a positive-duration outgoing match. The candidate excludes zero duration from the timer because a technical failure can look the same.

| Evidence | Stops the timer | `call_records` |
|----------|-----------------|----------------|
| Outgoing, duration > 0, one unmatched `_ID`, session window, same executive and organization | Yes. Not described as a human answer | One row. Talk time only if duration is at least 3 seconds and the existing answered filter passes |
| Outgoing, duration 0, outcome unknown | No | None until a manual disposition, which stays Level 0 |
| Known technical failure, or no row, or permission denied, or module missing | No | None |
| Two possible rows, unknown OEM type, incoming, missed, rejected | No | None |
| Manual disposition, dialer open, session row | No | Disposition may insert one Level 0 row linked to the session |
| Previous episode, other executive, other organization, replayed `_ID` | No | None |

Match the log number to the destination copied from the lead. Use `phoneLast10Digits` only when both numbers reduce to the Indian forms already in `phoneMatchVariants` (`10` digits, `91` plus 10, or `+91`). Any other prefix must equal the full stored digits. A last-10 collision with a different country code is a reject.

The device `DATE` must sit in `[session.created_at - 2 minutes, session.expires_at + 2 minutes]`. Those two minutes and a 15-minute session expiry are technical defaults. Offline upload may arrive until 24 hours after creation. The device date must still fall in the original window. `contact_receipt_at` is `clock_timestamp()` when the evidence insert is attempted after the lead and session locks, and it is kept only if that transaction commits. A retry does not replace it. The device clock is not the receipt. Equality with `due_at` is late.

Android's public call log does not label an outgoing row as a network failure. The candidate therefore does not treat duration 0 as eligible.
