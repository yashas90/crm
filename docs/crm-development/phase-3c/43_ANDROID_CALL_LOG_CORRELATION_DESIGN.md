# Android call-log correlation

Official Android references used on 8 December 2026: `Intent.ACTION_DIAL`, `TelecomManager.placeCall`, and `CallLog.Calls`. Google Play's SMS and Call Log policy is cited in `47_ANDROID_DISTRIBUTION_AND_IOS_LIMITATIONS.md`.

## What an ordinary app can do

`ACTION_DIAL` with a `tel:` URI opens the system phone app. The user places the call. It does not require `CALL_PHONE`. That is the current PropNinja path and the one to keep.

`TelecomManager.placeCall` requires `CALL_PHONE`. Android's reference says a managed `ConnectionService` call needs that permission, and emergency calls through this method are limited to the default or system dialer. Call-forwarding MMI codes are also refused unless the app is the default or system dialer. PropNinja does not need `placeCall` for personal SIM calling.

`CallLog.Calls` fields an app may query after `READ_CALL_LOG` is granted include `_ID`, `NUMBER`, `DATE` (start, milliseconds), `DURATION` (seconds), `TYPE`, and, when the platform and role allow it, `PHONE_ACCOUNT_ID` and `PHONE_ACCOUNT_COMPONENT_NAME`. `TYPE` includes incoming, outgoing, missed, rejected, blocked, voicemail, and answered-externally. Duration is the platform's connected duration. It is not ringing time. It is not proof that a person answered, and zero is not proof of a genuine customer no-answer. OEM builds can label a connected dial as a type other than outgoing. The current module already comments on that and then accepts unknown types. The new correlation must not treat unknown as verified outgoing.

`READ_CALL_LOG` is a restricted Play permission. Granting it on a sideloaded build does not make the row independently verified telecom evidence.

## Correlation rules

The device submits one candidate row for one server session. The server stores the raw row and a separate match result. Disposition is not part of the match.

A match requires all of the following:

- The session belongs to the authenticated executive and organization and is not expired beyond the grace below.
- The session's copied `assignment_episode_id` is the episode being evaluated. A later episode on the lead is ignored.
- `TYPE` is outgoing. Missed, rejected, blocked, incoming, and unknown stay unmatched.
- The number's last 10 digits equal the session destination's last 10 digits.
- `DATE` falls from the server session creation time, minus a 2-minute clock skew allowance, through the session expiry plus 2 minutes for the call-log flush. The existing client already looks back 5 seconds and retries for about 31 seconds. That client window is not the server rule.
- The call-log id has not already been accepted for this organization, executive, and device install.

If two unused outgoing rows fit one session, the result is ambiguous and stays unverified. If one row fits two open sessions, both stay unverified until the executive's device submits a single explicit pairing and the other session is left unmatched. The server does not pick the nearest row.

Missing permission, a thrown query, an empty cursor, a deleted log, a reinstall that loses ids, or a replaced device produces `evidence_missing`. That state is not `no_answer`, not a technical customer failure, and not a resolved timer.

Device `DATE` is evidence of the handset clock. It is not the escalation receipt clock. D-3C-05 still uses the authenticated server receipt.

Offline completion may upload the same payload later. The session id and call-log id make the write idempotent. An expired session can still accept a matching row only inside the grace above, and only onto the episode stored on the session. It cannot be copied onto the lead's current episode.

A clock change that puts `DATE` outside the window fails the match. The operational disposition can still be saved on `call_records` as self-reported. It does not become device evidence.
