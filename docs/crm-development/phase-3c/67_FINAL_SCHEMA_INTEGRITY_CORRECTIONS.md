# Schema integrity corrections

The migration is still not approved. D-3C-01 through D-3C-15 are approved. D-3C-01 through D-3C-13 are unchanged.

## Correction after independent SQL review

The candidate hash `fdf7378312ee3e7ae2612339a06a36b6110479aa92376599461f5af1e4c4ec11` is superseded. The review defects are corrected in `60_EXACT_PERSONAL_SIM_SCHEMA_APPROVAL_CANDIDATE.md`.

| Finding | Correction |
|---------|------------|
| A null session id returned before the immutability check | Non-null to null, and non-null to a different session, fail first |
| Last-10 destination match | Indian 10-digit, `91`, and `+91` match. Other numbers match only in full. Invalid values fail |
| CHECK accepted UNKNOWN | Each CHECK on the four new tables is `(expression) IS TRUE` |
| User and device foreign keys would block delete or cascade history | Those ids are not foreign keys. Insert triggers check them. History is not deleted or nulled |
| Session insert was not checked | One join checks organization, lead, assignee, episode, device, and installation |
| Evidence had no destination | `observed_destination_digits` must equal the session. A mismatch is not stored |
| Disable could not clear a required retry | Unresolved missing-manager recovery may pause with a null retry only while the schedule is disabled |
| Late contact then reassignment | The late resolution stays. The first notice goes to the original assignee's manager, not the new owner |
| Deleting a linked call reopened the unique index | `operational_link_committed` stays true |
| Runner and rollback | Tracking objects are created outside the migration transaction. Rollback checks all four tables and deletes only the 0074 tracking row |

No new management decision is opened. `hardDeleteLead` will fail when a session, evidence row, or escalation references the lead. That keeps history. The implementation batch must not delete those rows to force the purge.

## Correction after D-3C-14 and D-3C-15

`60_EXACT_PERSONAL_SIM_SCHEMA_APPROVAL_CANDIDATE.md` is the candidate. The hash `22aa4b37aaba809a150a604880e5df6eb56167ae8c4c2c969795be9378fc0f04` is superseded.

| Defect | Correction |
|--------|------------|
| The due index required `resolved_at IS NULL`, so a late contact left the scheduler before the first notice | D-3C-14. The due index keeps a late `contact_attempt` until `escalated_at` is set. The evidence transaction does not insert the notice. The scheduler inserts it once |
| Recovery could be read as still due after contact resolved | The recovery index requires `resolved_at IS NULL` and a retry timestamp. A missing-manager row whose contact is already resolved stores no retry and cannot gain a delivery |
| `notification_retry_at` was not tied to `missing_manager_at` | The check requires the retry to be null, or at or after `missing_manager_at` |
| The evidence guard required the lead's current episode and `authorized` | D-3C-15. A superseded session can store `previous_episode`. That insert does not update the current escalation and does not create `call_records` |
| `unauthorized_device`, incoming, missed, rejected, and unknown were stored reasons the guard or privacy rule could not reach | Those reasons are not stored. The insert is rejected |
| The acceptance window was not in the guard | The guard requires the normalized start inside the approved two-minute skew, duration at most 14400, and receipt inside `evidence_accept_until`. `normalized_call_start` is a separate column from `device_observed_at` |
| The migration mixed `CREATE INDEX CONCURRENTLY` with several commits | The isolated first run is one `drizzle-kit migrate` transaction and an ordinary unique index. `CONCURRENTLY` is withdrawn |

A late contact resolves the contact obligation and stays late. It does not remove the first notice. D-3C-10 still limits recovery to an unresolved episode. The sections below are the earlier correction history.

## Correction after conditional 3C.1R acceptance

The candidate in `60_EXACT_PERSONAL_SIM_SCHEMA_APPROVAL_CANDIDATE.md` replaces the earlier text. These are the defects that text still had:

| Defect | Correction |
|--------|------------|
| `escalated_at` and `missing_manager_at` were immutable even when the old value was null | Write-once. The first null-to-timestamp update is allowed. A later change is not |
| Evidence updates could change unprotected columns | Any update of `device_call_evidence` fails. A retry reads the committed row |
| Contact and resolution could be combined independently | `contact_attempt` requires eligible evidence, a receipt, and `resolved_at` at or after that receipt. An evidence id requires `contact_attempt`. Reassignment, unassignment, and archival cannot later become contact |
| A later session update could move the episode, destination, or device under existing evidence | Those authorization fields are immutable. Device id is write-once. Terminal states cannot return to `authorized` |
| `escalated_at` was not required to be at or after `due_at` | The new check requires that. Delivery still cannot be cleared or pointed at a second inbox id. Inbox delete may set `notification_id` null |
| Drizzle omitted constraints and indexes that SQL already named | The Drizzle block now uses those names. Triggers, `NOT VALID`, and concurrent index builds stay SQL-only |
| One open session was treated as proof of the legacy call | The service must receive the issued session id. A missing id stays Level 0 |

The earlier rows below remain the history of the previous correction. Where they say an old client is attached because one session is open, the table above replaces that rule.

The paragraph that said a late contact leaves the due index and is not notified is withdrawn. D-3C-14 requires that first notice. D-3C-10 still applies only to recovery.

| Defect | Revision | Future test | Limit that remains |
|--------|----------|-------------|--------------------|
| `enabled = false` required `activated_at` null, which erased the first activation | `activated_at` is set once. `disabled_at` is the latest disable. The check in `60` allows re-enable without clearing `activated_at`. A trigger rejects a later change to `activated_at` | Never enabled. Enable, disable, re-enable. A second disable keeps the original `activated_at` | Earlier disable instants are not separate rows. Only the first activation and the latest disable are stored |
| `notification_id` `ON DELETE SET NULL` broke the check that required the id | Delivery is `notification_delivered_at`. The inbox id may disappear. Insert the inbox row in the same transaction as that timestamp. Do not call `createNotification`. Reading sets `is_read` only. Current code has no notification delete | Delete or retain-cleanup the inbox row. A retry inserts nothing. A rolled-back insert leaves `escalated_at` unset | `notifications.user_id` still has no `ON DELETE`, so deleting a user who still has inbox rows stays restricted |
| A fixed 10-row missing-manager scan can keep selecting the same rows | `missing_manager_at` is the detection time and is not cleared. `escalated_at` is only the first evaluation. `notification_retry_at` moves forward with a 5-minute backoff, doubled and capped at 60 minutes. The partial index orders by that time. Batch size 100 is a default | More than 100 missing-manager episodes. Each poll selects a later set. Contact, reassignment, or an earlier disablement sends nothing | The cap is not an exact-time promise |
| Evidence and `call_records` each pointed at the other | Only `call_records.call_attempt_session_id` links the operational row. A trigger requires the same organization, lead, actor, and destination digits. One session, one row | Concurrent manual and automatic submits. An old client without a session id attaches only when the server finds exactly one open session for that actor, lead, and destination | A second legacy log after the session is consumed can still insert a normal unlinked row. That is a different call, not a second copy of the first |
| Evidence did not record direction, destination, or why it was ineligible | Those columns are in `60`. Eligible requires outgoing and duration greater than 0 and a null reason. Positive duration can stay ineligible. Mismatched personal numbers are not inserted | Zero, one, two, and three seconds. Technical failure with positive duration. Incoming and unknown direction | The database cannot prove the handset made the call |
| `timely_processed_late` cannot occur if receipt and resolution commit together and the receipt is not backdated | Stored classes are `timely` and `late` only. A lock wait that passes `due_at` is late. A notification that committed first stays in place | Two connections, evidence and the job, both orders, with `pg_stat_activity` | Device time is still not the receipt |
| Fifteen minutes was both the dial deadline and the evidence deadline | `expires_at` is the last moment a new dial may start. A call that starts inside that window may finish later. `evidence_accept_until` is a later submit deadline. Technical defaults: 15-minute initiation, 2-minute device skew, 4-hour call, 7-day offline submit. Changing them does not need a new check, because the deadlines are stored on the session | A 20-minute call that started inside the window counts. A dial after `expires_at` does not | A modified client can still forge the device timestamp |
| A new AsyncStorage installation would make the same Android `_ID` unique again | `getOrCreateDeviceId` and `getOrCreateInstallationId` both create new values when AsyncStorage is empty. Uninstall clears it. `upsertAgentDevice` then inserts a new `agent_devices` row and marks the old row not current. The old call fails the new session window unless the timestamp is forged. The same server device row rejects a reused `_ID` | Reinstall and submit an old `_ID`. Same installation, reused `_ID` | Forged timestamp plus a new device row is still Level 2 residual risk. No IMEI |
| A client version header cannot authorize a personal-call upload | `POST /api/locations/call-logs/bulk` must persist nothing and must not log the numbers. Return the success shape the current cursor expects so old apps stop retrying the same batch. The version header is ignored. Escalation stays off until this discard is verified | Forged version. A personal number is absent from `agent_call_logs` | Old apps still transmit until they are replaced. Historical rows are not deleted |

The contact check now rejects `timely` when `contact_receipt_at >= due_at`, and it rejects `late` when the receipt is earlier than `due_at`. Once `resolved_at` or `resolution_reason` is set, the guard trigger does not allow a later evidence write to replace a reassignment, unassignment, or archival resolution. The SQL for each row is the candidate in `60_EXACT_PERSONAL_SIM_SCHEMA_APPROVAL_CANDIDATE.md`.
