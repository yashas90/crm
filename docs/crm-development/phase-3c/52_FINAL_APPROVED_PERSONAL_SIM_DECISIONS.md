# Final approved personal SIM decisions

Approved for this phase. Not a schema approval and not an implementation start.

| ID | Decision |
|----|----------|
| D-3C-01 | Asia/Kolkata. Tuesday–Sunday. 10:00–19:00. Monday off. 30 accumulated working minutes |
| D-3C-02 | Eligible evidence may stop the timer. Technical failure, missing evidence, ambiguous evidence, and manual self-report do not. Read with D-3C-12. Device evidence is not carrier proof |
| D-3C-03 | Reporting manager, then general manager, otherwise missing-manager review. No fan-out |
| D-3C-04 | Existing `due_at` and schedule snapshot stay frozen |
| D-3C-05 | Keep escalation and notification history. Receipt before `due_at` is timely. Receipt at or after `due_at` is late. The schema does not store `timely_processed_late`: acceptance and resolution commit together, and a lock wait is not backdated |
| D-3C-06 | Re-enable uses the original deadline. No retrospective timers |
| D-3C-07 | No holiday or break calendar in this phase |
| D-3C-08 | Personal SIM through the existing `tel:` dialer. No required cloud telephony or company caller ID. The Exotel plan is historical |
| D-3C-09 | `contact_receipt_at < due_at` is timely. `contact_receipt_at >= due_at` is late. Equality is late |
| D-3C-10 | One later internal notification if a responsible manager appears, the feature is enabled, the episode is still current and unresolved, the lead is still eligible, and no notification exists for that episode |
| D-3C-11 | Eligible device evidence may become one `call_records` row. One logical call is not two rows. Talk-time, TCF, incentives, targets, leaderboards, and report definitions stay as they are |
| D-3C-12 | Mode B. Level 2 device evidence may stop the internal timer. It is not carrier proof |
| D-3C-13 | Option A. Only a correlated outgoing Android row with duration greater than 0 may stop the timer, and only after the session, direction, destination, device, and current-episode checks pass. Zero duration is stored and is ineligible. A known technical failure is ineligible at any duration. Positive duration does not prove a person answered. Zero duration does not prove no answer, busy, or rejection. A genuine zero-duration attempt may still be escalated |
| D-3C-14 | Strict SLA. Once the 30-working-minute deadline passes without timely eligible evidence, the breach is kept. An eligible manager receives the first internal notice when the feature is enabled and the notice conditions hold. Late eligible contact does not suppress that first notice and does not erase the breach. Receipt at `due_at` is late. Order of scheduler and evidence does not change the outcome. At most one committed notice. D-3C-10 recovery is unchanged and still requires the contact obligation to be open |
| D-3C-15 | A legitimately correlated previous-episode call is stored ineligible with `ineligibility_reason = previous_episode`. It must match the original session, organization, actor, lead, episode, destination, device, initiation window, and acceptance deadline, and it must not be a replay. It never resolves the current episode, never becomes eligible, never replaces a committed resolution, and is never attached to a later episode. Unauthorized, unrelated, or fabricated rows are not stored |

Distribution channel is not chosen. An iOS exemption is not approved. Historical `agent_call_logs` retention is not approved.
