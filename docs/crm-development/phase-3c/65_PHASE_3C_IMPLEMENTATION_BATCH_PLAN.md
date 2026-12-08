# Implementation batches

3C.1R is implemented locally and is waiting for management acceptance. It is not production release. Schema approval is still the gate for 3C.2A. Later batches are not started.

| Batch | Depends on | Scope |
|-------|------------|-------|
| 3C.1R | Authorized for this branch. No schema | Done locally. See `68_PHASE_3C_1R_CALLING_PRIVACY_IMPLEMENTATION_REPORT.md`. Not a production release |
| 3C.2A | This corrected candidate approved | Hand-written `0074_personal_sim_calling` only. Flag stays false |
| 3C.2B | 3C.2A and a distribution choice before a public build | Structured evidence submit for the new session. 3C.1R already covers the privacy discard |
| 3C.2C | 3C.2B | Sessions, evidence, one `call_records` row per session |
| 3C.2D | 3C.2A | Working-time function and timer insert when enabled |
| 3C.3A | 3C.2C and 3C.2D | Job, manager routing, one recovery notification, no push |
| 3C.3B | 3C.3A | Web and mobile labels |
| 3C.4A | 3C.2B | The device list in `64` |
| 3C.4B | 3C.3B | `63` plus signed-in checks |
| 3D | 3C.4B | Integrated lead QA |
| 4 | 3D | Sales Executive Workspace, including incoming match if still wanted |

Rollback before rows exist drops the new objects. After that, fix forward without deleting history.
