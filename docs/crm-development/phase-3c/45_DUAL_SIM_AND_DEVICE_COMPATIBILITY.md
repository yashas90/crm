# Dual SIM and device compatibility

The app does not read the SIM's telephone number. `SubscriptionManager` line-number APIs often return empty, and they need `READ_PHONE_NUMBERS` or a privileged role. The CRM user profile phone is not the caller ID the customer will see. Carrier caller ID can still differ from both.

## Enrollment

The executive confirms, in the app, the personal number they expect customers to see. That confirmation is a declaration, not a SIM read. The server stores it as the enrolled calling number for that user. A later call-log row may include `PHONE_ACCOUNT_ID` when the platform returns it. The app shows that label if present and asks the executive to confirm it still matches the enrolled number. A mismatch does not block the operational log. It marks the evidence row `caller_id_unconfirmed` and keeps it out of any future Mode B match until the executive confirms again.

## How the call chooses a SIM

Recommended path: keep `ACTION_DIAL`. The system phone app applies the executive's default calling SIM or shows its own SIM picker. PropNinja does not need to be the default dialer for that.

`TelecomManager.placeCall` with `EXTRA_PHONE_ACCOUNT_HANDLE` is not the recommendation. Selecting an account reliably is restricted, and `placeCall` requires `CALL_PHONE`. Becoming the default dialer would be a separate product decision. It is not required for personal SIM calling, and it is not proposed.

## Cases

| Case | Behavior |
| --- | --- |
| Two SIMs, user has an Android default for calls | The system dialer uses that default after the `tel:` handoff |
| Two SIMs, no default | The system dialer prompts. PropNinja does not suppress that prompt |
| Preferred SIM stored in PropNinja | Display and confirmation only. The app does not force the radio onto that subscription |
| SIM disabled, removed, or swapped | The dialer reports the failure in its own UI. A missing call-log row stays `evidence_missing` |
| eSIM | Treated as another subscription. No separate API is assumed |
| OEM dialer that writes `UNKNOWN` | The row is stored and stays unverified. It is not upgraded to outgoing |

Compatibility has to be tested on physical dual-SIM devices. An emulator call log is not sufficient. The matrix is in `50_NATIVE_CALLING_TEST_AND_ACCEPTANCE_MATRIX.md`.
