# Metric and incentive compatibility

Formulas stay. A new column does not change a total by itself.

| Consumer | Current rule | Effect of an evidence-linked row |
|----------|--------------|----------------------------------|
| `answeredCallFilter` and `connectedTalkTimeFilter` | Duration at least `MIN_TALK_SECONDS` (3), status not missed, rejected, or failed, and not an explicit non-answer token | 1–2 seconds and a `no_answer` outcome add no talk time. A row of at least 3 seconds with `answered` / `completed` adds talk time once |
| `excludeDuplicateCallRecordSql` | Hides a second row for the same user, last-10 phone, and start within 2 seconds | Session uniqueness stops the second insert. The SQL still hides older duplicates |
| Lead detail call counts | `status = completed` versus `missed` | Unchanged definitions |
| `combinedCallStats` | Classifies CRM rows and can include `agent_call_logs` | New evidence is not written to `agent_call_logs`. Personal rows already there are unchanged |
| Daily and monthly targets, leaderboards | Existing report queries on those filters | Same filters. No new denominator |
| TCF and `incentiveMath` | Deal and target inputs, not a raw call-log duration | No change from a device row. Regression is the existing incentive fixtures plus one duplicate-call case that must stay one credit |

Ring time is not added. Device duration is not labeled a confirmed human conversation. Unknown and zero-duration evidence do not create a `call_records` row, so they cannot move these totals. One and two seconds can stop the timer and still fail `answeredCallFilter`. Three seconds and above can add talk time once. The row-by-row cases are in `57_FINAL_DEVICE_EVIDENCE_ELIGIBILITY_MATRIX.md`. A manual Level 0 row uses the outcome the executive picked and the existing mapper.

Phase 3C.1R did not change these formulas. `MIN_TALK_SECONDS` stays 3. A missing, denied, failed, ambiguous, or zero-duration read no longer inserts a `no_answer` row, so new call counts lose those fabricated rows. A measured outgoing duration of 1 or 2 seconds still uses `outcomeFromTalkSeconds` and can insert `no_answer`. That is the existing 3-second rule, not a missing log. New `agent_call_logs` rows stop. Reports that include that table stop gaining device rows. That is discontinued collection, not a zero and not an incentive-formula change. `incentiveMath` does not read `call_records` or `agent_call_logs`. Historical device rows stay. This batch does not resolve the escalation timer.
