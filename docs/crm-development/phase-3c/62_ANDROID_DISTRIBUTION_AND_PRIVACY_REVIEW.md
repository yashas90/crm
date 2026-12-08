# Distribution and privacy review

Retrieved 2026-12-08. [Use of SMS or Call Log permission groups](https://support.google.com/googleplay/android-developer/answer/10208820) allows `READ_CALL_LOG` for the default Phone or Assistant handler, or a declared exception. CRM logging is not on that list. Public Play approval is not guaranteed. Enterprise or managed distribution still shows the Android permission dialog and does not remove privacy duties. Neither channel is approved.

| | Public Play | Enterprise build |
|--|-------------|------------------|
| `tel:` calling | Feasible now | Feasible now |
| `READ_CALL_LOG` | Blocked unless Play grants an exception or the app becomes the default dialer, which this design rejects | Possible if the user grants it. Policy and consent still apply |
| Updates | Play | EAS or an internal store |
| Offboarding | Uninstall does not delete CRM evidence | Same |

The current plugin already declares `READ_CALL_LOG`. That is a public-listing risk until the channel is chosen. Minimum permission for dialing remains none beyond `tel:`.

iOS can dial and save a manual disposition. It cannot produce Level 2 evidence, so a genuine iOS call does not stop the timer. Exempting iOS executives would be a new policy. It is not in this candidate. Cloud telephony is not the fallback.

Incoming CRM matching is a later Sales Executive Workspace item. It is not in migration 0074. Unmatched personal calls stay off the upload. Historical `agent_call_logs` rows need a retention decision before anyone deletes them. No cleanup SQL is included.

Employee notice and Indian privacy review are release blockers, not a substitute for the on-device filter.
