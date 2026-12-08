# Call session and device evidence

The server copies organization, actor, lead phone, and `assignment_episode_id` under the lead lock. The client does not supply them. `created_at` is `clock_timestamp()` after that lock. Expiry is 15 minutes later. The session does not insert `call_records`, talk time, incentives, or an escalation stop.

States: `authorized`, `superseded` when the episode or owner changes before dial, `expired` when the window passes with no evidence, `consumed` when one evidence row or one Level 0 disposition is stored. Ordinary calling is allowed when no escalation row exists. The episode uuid is still copied and is not a foreign key.

A to B to A leaves the E1 session on E1. Delayed evidence cannot update E3. Same-user and history-less reassignment, NA-pool release, calling-data reassignment, round-robin, unassignment, and archive follow the Phase 3B episode rules. Lazy initialization does not create a timer or a session. User delete does not delete evidence.

One evidence row per session. One `(agent_device_id, call_log_id)` across sessions. A second session cannot reuse that `_ID`. Multiple open sessions to the same number require exactly one unmatched outgoing row each, or neither attaches. A second device is a different `agent_devices` id. Reinstall creates a new device row. No IMEI.

Web Call Customer creates the same session. Any registered device for that user may show it. The first confirm consumes it. Refresh picks it up. A new push for that prompt is a separate review and is not the escalation notification.
