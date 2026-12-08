# Native calling test and acceptance matrix

Not executed. Mocks do not accept Android call-log behavior. A later test pass needs physical Android phones, at least one dual-SIM device, and one iPhone. No test may use a production database or place calls to real customers. Use consented test numbers.

| Case | Expected |
| --- | --- |
| Call session, then reassignment | Evidence stays on the session's episode. The new episode's timer is unchanged |
| A to B to A, delayed upload | The late row still names the original episode. It does not close the new A episode |
| Same-user reassignment | A new episode id does not inherit the old session |
| Duplicate call-log id | Second submit is a no-op |
| Forged outcome or duration | Server keeps the stored device fields. Disposition cannot replace them |
| Forged device timestamp outside the window | Unmatched. Timer unchanged |
| Call-log permission denied | `evidence_missing`. Not `no_answer` |
| No call-log row | `evidence_missing`. Not `no_answer` |
| Duration 0 on a real outgoing row | Matched as an outgoing row only if Mode B is approved. Does not count as genuine no-answer |
| Unknown or ambiguous type, or two fitting rows | Unverified |
| Two calls to the same number | Two sessions, two rows, or both unverified if the pairing is ambiguous |
| Dual SIM | System picker or default SIM. App does not force a subscription |
| Offline, then sync | One operational row and one evidence submit |
| Clock change | Outside the skew window, evidence is rejected |
| Reinstall | New install id. Old call-log ids are not replayed as new proof |
| Personal number that is not a CRM lead | Not uploaded by the new path |
| Other organization | Rejected |
| Executive without lead access | Session create returns not found |
| Disposition versus evidence | Both stored. Disposition does not resolve escalation |
| Disablement | No new timer and no new escalation notification. Existing deadlines stay |
| Two manager notifications | Still one recipient under D-3C-03 |
| TCF and incentives | Unchanged when evidence is written. D-3C-11 remains pending |

Android versions to cover before any evidence build: a current supported API and one older API still in the app's minSdk, on at least two OEM dialers. Record the call-log type and duration the OEM actually wrote. Do not treat the emulator's call log as that record.

Acceptance of this document is a design review. It is not acceptance of Mode B, Play distribution, or a production release.
