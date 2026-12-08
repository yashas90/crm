# Approved Phase 3C management decisions

Approved on 2026-12-08. These seven decisions are closed. They are not open questions.

| ID | Approved policy |
|----|-----------------|
| D-3C-01 | Dedicated office calendar, independent of GPS tracking and attendance. Timezone `Asia/Kolkata`. Working days Tuesday, Wednesday, Thursday, Friday, Saturday, Sunday. Monday is the weekly off. Open 10:00. Close 19:00. Threshold 30 accumulated working minutes |
| D-3C-02 | Count a verified successful outbound call and a genuine unsuccessful outbound call. Exclude technical failures. An unsuccessful call counts only with trustworthy evidence that an outbound attempt happened. Incoming misses, dialer taps, notes, status changes, unverified manual entries, WhatsApp, email, technical failures, and previous-episode events do not count |
| D-3C-03 | Recipient order: active same-organization reporting manager (`users.reporting_to_id`), then active same-organization general manager (`users.general_manager_id`), otherwise a persistent missing-manager state. No fan-out. Existing lead visibility stays |
| D-3C-04 | Freeze `due_at` and the schedule snapshot on the episode. Later schedule edits apply only to episodes created after the edit |
| D-3C-05 | Keep escalation and notification history. A timely trusted server receipt that is processed late is not a genuinely late contact. Client timestamps are not the receipt clock. Do not delete history |
| D-3C-06 | Disabled: no new timers and no new escalation notifications. Existing rows stay. Verified contact resolution of those rows continues. Re-enable resumes the original deadlines. Assignments made while disabled do not gain a retrospective timer. Deadlines are not paused or recomputed |
| D-3C-07 | No holiday calendar, breaks, per-person calendars, or overnight shifts. The working-time function must be able to accept a future calendar without being replaced. Until that exists, a holiday that falls on Tuesday–Sunday still counts as working time |
| D-3C-08 | Hybrid calling. Keep native and manual calling, `POST /api/calls/log`, and `call_records` as operational history. A separate verified channel may resolve the 30-minute timer only with trustworthy evidence for the episode that was current when the session was created. Do not mark existing call records verified and do not verify them retrospectively. Exotel is the preferred evaluation candidate. Connecting an account, a commercial commitment, and production integration are not authorized. The design stays provider-independent where that is practical |

The earlier recommendations in `14_MANAGEMENT_DECISION_REGISTER.md` are historical. Where they differ, `52_FINAL_APPROVED_PERSONAL_SIM_DECISIONS.md` wins.

D-3C-09 through D-3C-15 are approved in `52_FINAL_APPROVED_PERSONAL_SIM_DECISIONS.md`. D-3C-13 allows only a positive-duration outgoing device row to stop the timer. D-3C-14 keeps the first overdue notice after a late contact. D-3C-15 stores previous-episode evidence as ineligible. Personal SIM calling is the primary path.
