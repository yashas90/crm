# Final approved personal SIM decisions

Approved for this phase. Not a schema approval and not an implementation start.

| ID | Decision |
|----|----------|
| D-3C-01 | Asia/Kolkata. Tuesday–Sunday. 10:00–19:00. Monday off. 30 accumulated working minutes |
| D-3C-02 | Eligible evidence may stop the timer. Technical failure, missing evidence, ambiguous evidence, and manual self-report do not. Read with D-3C-12. Device evidence is not carrier proof |
| D-3C-03 | Reporting manager, then general manager, otherwise missing-manager review. No fan-out |
| D-3C-04 | Existing `due_at` and schedule snapshot stay frozen |
| D-3C-05 | Keep escalation and notification history. Separate timely receipt, late contact, and timely evidence processed late |
| D-3C-06 | Re-enable uses the original deadline. No retrospective timers |
| D-3C-07 | No holiday or break calendar in this phase |
| D-3C-08 | Personal SIM through the existing `tel:` dialer. No required cloud telephony or company caller ID. The Exotel plan is historical |
| D-3C-09 | `contact_receipt_at < due_at` is timely. `contact_receipt_at >= due_at` is late. Equality is late |
| D-3C-10 | One later internal notification if a responsible manager appears, the feature is enabled, the episode is still current and unresolved, the lead is still eligible, and no notification exists for that episode |
| D-3C-11 | Eligible device evidence may become one `call_records` row. One logical call is not two rows. Talk-time, TCF, incentives, targets, leaderboards, and report definitions stay as they are |
| D-3C-12 | Mode B. One correlated outgoing Android call-log row may stop the internal timer. It is device-reported evidence. Manual outcome, dialer open, session create, missing row, ambiguous match, known technical failure, incoming, another episode, another executive, and a replay do not qualify. Zero duration is not no-answer. Positive duration is not proof a person answered |

Distribution channel is not chosen. Public Play and enterprise distribution are both unevaluated as an approval.

The candidate in `60_EXACT_PERSONAL_SIM_SCHEMA_APPROVAL_CANDIDATE.md` does not let a zero-duration row stop the timer. Android does not show whether that row was a real ring or a technical failure. That exclusion is part of the candidate, not a silent extra rule. Management can reject the candidate if zero-duration rows must count.
