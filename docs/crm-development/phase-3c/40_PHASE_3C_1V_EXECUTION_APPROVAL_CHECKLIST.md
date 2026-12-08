# Phase 3C.1V execution approval checklist

Superseded on 8 December 2026 for the primary calling workflow. Do not start an Exotel trial from this list. Personal SIM architecture is `41_PERSONAL_SIM_CALLING_ARCHITECTURE.md`.

This checklist does not authorize the test. It is the list a later approval has to cover. Migration 0074, CRM integration, Railway, recording, and transcription are out of that approval.

- Dedicated Exotel trial, not the production account. The testing guide says there is no separate sandbox.
- API key, token, and account SID issued to that trial and stored outside Git. They are not pasted into chat.
- Account region recorded from the dashboard.
- At most ten OTP-whitelisted participant numbers. Named participants have agreed to the calls.
- Caller ID is the single trial ExoPhone.
- Callback endpoint, if used, is not a production CRM route.
- Harness uses synthetic session ids, no CRM database, and `Record=false`.
- Attempt cap 12. No credit purchase. Stop when the dashboard balance cannot cover the next attempt. The trial page does not publish a rupee balance.
- V14, V16, V17, and V18 stay mocked. V15 runs only if V09 shows `CustomField` on an authenticated read.
- After the run: rotate the token, remove the whitelist, and close or abandon the trial so it is not upgraded into production by default. The trial page says configuration can carry over on upgrade.
- Results are written back as evidence notes. They do not by themselves approve the schema.

The next authorization is permission to create that trial and execute this checklist. It is not permission to implement Phase 3C.2.
