# CRM Development Changelog

## 2026-12-18 — Employee release 1.0.55

### Recorded

- Android 1.0.55, versionCode 56, corrects the Calling Data status save. APK `C:\Users\Admin\Desktop\PropNinja-CRM-2.0-v1.0.55.apk`, 35,418,666 bytes, SHA-256 `0E96AE1CD1F86124F5E40E61391A1BCB89EBA2F6585E4A98DADD33FD2334FDDD`, certificate SHA-256 `3f3f3e61d6b19662461ff7a34dbd81d2a1d2a4298a306c214e4d37b10920a511`, arm64-v8a, package `com.propninja.crm`, production API `https://crm-production-e81d.up.railway.app`, manifest resource `xml/production_cleartext_disabled`. 1.0.54 was not overwritten. After a cold call, 1.0.54 waited on a short handset-log poll and, when the row was still missing, cleared the call and told the employee no call was placed. The status sheet never opened. When the log was found, a rejected talk-time upload aborted the customer-status save before `POST /api/agent/log-outcome`. 1.0.55 opens the sheet as soon as the employee returns, keeps waiting for the real call log in the background, and still saves the chosen status if that upload fails. Talk time is attached only from a matched outgoing row and is not invented when the handset log is missing. Connected and not-connected totals are not guessed from the sales status.
- The sheet scrolls, the button says Saving while the request is in flight, and it closes only after the server accepts the outcome. A failed or pending save leaves the customer on the list.

### Not done

- No Railway deploy. No Vercel deploy. No schema change. No production customer write. The Advanced Command Centre remains on the local main branch and is not in this release.

## 2026-12-18 — Employee release 1.0.54

### Recorded

- Android 1.0.54, versionCode 55, is the current employee release. APK `C:\Users\Admin\Desktop\PropNinja-CRM-2.0-v1.0.54.apk`, 35,418,494 bytes, SHA-256 `46C88AF7CBB5D79DAE2F9FF27731B53A2C7D1F7D94B630DDCC2AA7A8226F8800`, certificate SHA-256 `3f3f3e61d6b19662461ff7a34dbd81d2a1d2a4298a306c214e4d37b10920a511`, arm64-v8a, package `com.propninja.crm`, production API `https://crm-production-e81d.up.railway.app`, manifest resource `xml/production_cleartext_disabled` (`0x7f150004`). 1.0.53 was not overwritten.
- Calling Data header is one fixed block: title, two stat lines, search, one sideways filter row, and a 40px Request Data button. City and property filters no longer wrap. The 52px call-banner slot stays reserved. On a 720×1600 emulator the list viewport was 891px and the customer name and Call Now sat on the same card. At 720×1280 the viewport was 571px. At font scale 1.3 it was 847px. Filters stayed on one row.
- A contact leaves the list when the server confirms Not Interested, Invalid, Do Not Call, a lead conversion, or removal after three attempts. Callback and retry stay. A failed or pending save does not remove the card. A stale list payload cannot put a confirmed removal back. Counters update from that confirmed result, then the stats request replaces them with the server totals. The list offset is not restored, so the next customer moves up once.
- Emulator, 10 minutes idle on Calling Data: 36 samples, stayed on the screen, 35 samples at y=674, one 36px shift on the last sample, no reversal. Isolated API logs from the device: 11 not interested, 9 invalid, 8 do not call, 8 callback, 8 no-answer, and one lead after the project was selected. The retained callback stayed (`status=callback`, not deleted) and the remaining count stayed 40. Header after that save: Pending 39, Attempted 99, Connected 74, Not connected 17, Interested 1, Leads 1, Callbacks 1. No duplicate pool lead. No Railway deploy. No Vercel deploy. No schema change.

### Not done

- The physical employee handset has not installed 1.0.54. If Calling Data scrolls by itself, collect Profile → Share diagnostic report before another list change.

## 2026-12-18 — Employee release 1.0.53 freeze

### Recorded

- Android 1.0.53, versionCode 54, is the current employee release. APK `C:\Users\Admin\Desktop\PropNinja-CRM-2.0-v1.0.53.apk`, 35,417,956 bytes, SHA-256 `716DEF6F334141761E0988BF4710180957CE34AF4A02642B17171307556C64A7`, certificate SHA-256 `3f3f3e61d6b19662461ff7a34dbd81d2a1d2a4298a306c214e4d37b10920a511`, arm64-v8a, production API `https://crm-production-e81d.up.railway.app`, cleartext disabled (`xml/production_cleartext_disabled`). 1.0.52 was not overwritten.
- Data Centre keeps one scroller. The header and the refresh banner sit outside it. A confirmed card stays, with call actions disabled, until the employee refreshes or leaves the tab.
- Playwright search and pipeline failures were the test setup. A manager cannot see a lead the existing assignment rules place outside their team, and the pipeline name is a button. Those two tests now sign in as admin and wait for the created row. No search or pipeline product change. The full isolated suite then passed 46 tests.
- The mobile screen-stability test no longer types its screens as `never`. `tsc --noEmit` is clean.
- Jest still needs `--forceExit`. Location tracking leaves its heartbeat, status re-check, and watchdog running after a screen mount. That runtime was not changed.

### Not done

- No 1.0.54. No Railway deploy. No Vercel deploy. No production data write and no schema change. Physical handset acceptance is still pending. Do not change Data Centre again without a Profile diagnostic report from a phone that still scrolls.

## 2026-12-09 — Phase 14 release blocker closure

Branch: `mvp-local-integration`.

### Recorded

- Booking, sole-admin, seed, and corrupted-migration checks now run on fresh disposable databases. Booking history still cannot be deleted.
- `POST /api/auth/refresh` has a dedicated per-IP limit, default 30 requests each minute. A concurrent refresh rotates one session and rejects the replay.
- Login no longer requests a blocked third-party image or font.
- The 100,000-lead disposable list executed in 39 ms. Analytics overview with 10,000 leads and 50,000 calls took about 4.7 s, above the 2 s test budget.

### Not done

- No production deploy, no remote push, and no merge to master. Linux standalone, physical Android, and PostgreSQL 16 remain open.

## 2026-12-09 — Phase 14 local MVP acceptance

Branch: `mvp-local-integration`.

### Recorded

- Release 1 modules stay locally accepted. Migration 0078 on `propninja_phase9_test` matches SHA-256 `175dfbe07a5ef59c9bd8ffc864b7a740cea7eb73be3d5a9cd7fcd2baf63b5e5d`.
- A disposable database migrated from 0077 to 0078, and a dump of the Phase 9 database restored with the same collection total, earned total, and migration hash.
- Linux standalone and physical Android verification were not run. Windows standalone symlink EPERM remains the known local build failure.

### Not done

- No production deploy, no remote push, and no merge to master. The release blockers in `product-roadmap/RELEASE_BLOCKERS.md` stay open.

## 2026-12-09 — Phase 9 policies approved

Branch: `phase-9-finance-incentives-gold-sheet`.

### Recorded

- D-P9-FIN-14 through D-P9-FIN-19, D-P9-APP-07 through D-P9-APP-11, D-FIN-01, and D-FIN-03 are approved.
- Migration 0078 remains unapplied. SHA-256 `f0f4879e88232caf5f54847648d06e5919b82c032164210b2ccc146b86ab740d`.

### Not done

- No production deploy and no remote push. Phase 11 has not started.

## 2026-12-09 — Phase 9 local finance MVP

Branch: `phase-9-finance-incentives-gold-sheet`.

### Recorded

- Incentive calculation now follows the approved retroactive base slab, team-salary thresholds, and the N1 mentor bonus record.
- Appraisal approval does not change salary. Collection installment table 0078 is proposed and not applied.
- Phase 2 D-FIN-01 and D-FIN-03 stay open.

### Not done

- No production deploy and no remote push. Phase 11 has not started.

## 2026-12-09 — Phase 7 local MVP acceptance

Branch: `phase-7-bookings-sales`.

### Recorded

- Migration 0077 is applied on `propninja_phase7_test` with hash `26b13b9546ad0f239fb118ddacaec85576a4d6c9c62d7910345229f8bbabd4bd`.
- Sales bookings are the confirmed-achievement source. Property sale value is not company revenue.

### Not done

- No production deploy, no remote push, no Phase 8, and no Phase 9 work. Physical Android acceptance remains open.

## 2026-12-08 — Phase 7 booking snapshot proposal

Branch: `phase-7-bookings-sales`.

### Recorded

- Confirmed-booking achievement stays unavailable. The proposed `sales_bookings` snapshot is not applied.
- Booking PDF lists now say the preparer is not the sales owner. Unit price stays property sale value.

### Not done

- No schema execution, no production deploy, no remote push, and no Phase 8 or Phase 9 work.

## 2026-12-08 — Phase 6 site visit management

Branch: `phase-6-site-visit-management`.

### Recorded

- Manual confirmation uses the existing `confirmed_by_client` flag. Scheduling, reminders, and calendar export do not set it.
- Visit lists, the calendar, the sales workspace, and mobile visit detail reuse the current visit APIs. Completed visits remain the only visits that count toward individual targets.
- Booking conversion, new customer messaging, and a new visit status were not added.

### Not done

- No schema change, no production deploy, no remote push, and no Phase 7 work.

## 2026-12-08 — Phase 5 simplified developers and projects

Branch: `phase-5-projects-developers`.

### Recorded

- Developers stay on `projects.builder_name`. The simplified project form asks for a developer and a project name and keeps the existing residential type default.
- Manage Projects shows developer, name, availability, search, a developer filter, and grouping. The previous project wizard remains behind advanced details.

### Not done

- No schema change, no production deploy, no remote push, and no Phase 6 work.

## 2026-12-08 — Phase 4 sales workspace

Branch: `phase-3c-accelerated-implementation`.

### Recorded

- Sales executives get one workspace for the daily queue, follow-ups, visits, monthly targets, and existing performance links.
- Daily call, talk-time, follow-up, and site-visit targets remain unsupported because `agent_targets` does not store them.

### Not done

- No schema change, no production deploy, no remote push, and no Phase 5 work.

## 2026-12-08 — Phase 3C conditional acceptance

Branch: `phase-3c-accelerated-implementation`.

### Recorded

- Migration 0075 is applied on the isolated phase 3C and phase 3A databases. Unresolved missing-manager recovery delivers one internal notice.
- Admin, manager, and sales-executive browser flows were exercised on the local app. Physical Android validation remains a release check.

### Not done

- No production or staging deploy, no remote push, and no Phase 4 implementation.

## 2026-12-08 — Phase 3C missing-manager blocker

Branch: `phase-3c-accelerated-implementation`.

### Recorded

- Unresolved recovery delivery is rejected by the applied trigger with SQLSTATE `P0001`. The service still refuses that write.
- Proposed migration 0075 is in the repository and is not applied or journaled. Migration 0074 was not changed.

### Not done

- No production or staging deploy, no remote push, and no Phase 4 work.
- Delivery cannot be accepted until 0075 is approved and applied.

## 2026-12-08 — Phase 3C runtime and client integration

Branch: `phase-3c-accelerated-implementation`.

### Recorded

- Personal SIM session, evidence, and escalation services were run against the disposable phase 3C database. Twelve runtime tests passed. Unresolved missing-manager delivery remains blocked by the approved trigger.
- Web escalation review and the Android session-before-dial path are in the client. iOS stays manual. Physical Android validation was not run.

### Not done

- No production or staging deploy, no remote push, no schema change, and no Phase 4 work.
- Full regression and a stable browser save flow remain open.

## 2026-12-08 — Personal SIM local implementation

Branch: `phase-3c-accelerated-implementation`.

### Recorded

- Migration 0074 was created from the approved candidate and applied only to the new disposable database `propninja_phase3c_migration_test` on `127.0.0.1:5434`.
- The personal SIM session, evidence, and escalation services are implemented. Escalation stays off until an admin enables the schedule.
- Web has an escalation settings page. Mobile can call the session and evidence endpoints. Physical Android tests were not run.

### Not done

- No production or staging deploy, no remote push, and no Phase 4 work.
- Full regression and physical-device acceptance remain open.

## 2026-12-08 — Independent SQL review corrections

Branch: `phase-3c-1r-calling-privacy-remediation`.

### Recorded

- The unapplied candidate now rejects clearing or moving a call session link, matches Indian numbers without a universal last-10 rule, and wraps its checks so NULL does not pass.
- Actor and device history is not a foreign key, so user delete and device cascade do not erase it.
- A late contact that is reassigned before the scheduler still owes one notice to the original assignee's manager.
- Migration 0074 is not created.

### Not done

- No database execution, product change, migration approval, or production release.

## 2026-12-08 — Final schema candidate for isolated migration approval

Branch: `phase-3c-1r-calling-privacy-remediation`.

### Recorded

- D-3C-14 and D-3C-15 are approved. D-3C-01 through D-3C-13 are unchanged.
- A late contact stays on the due index until the first overdue notice commits. Recovery still requires an unresolved contact.
- Previous-episode evidence can be stored ineligible and cannot resolve the current episode or create an operational call row.
- The isolated migration candidate is one transaction with an ordinary unique index. Migration 0074 is not created.

### Not done

- No database execution, product change, migration approval, or production release.

## 2026-12-08 — Schema SQL integrity correction

Branch: `phase-3c-1r-calling-privacy-remediation`.

### Recorded

- The unapplied candidate now allows the first escalation timestamp, keeps evidence append-only, and ties contact resolution to eligible evidence.
- An evidence-aware call log must carry the issued session id. A legacy log without it stays Level 0.
- Migration 0074 is not created.

### Not done

- No database execution, product change, or migration approval.

## 2026-12-08 — Phase 3C.1R conditional local acceptance

Branch: `phase-3c-1r-calling-privacy-remediation` at `d346607`.

### Recorded

- Phase 3C.1R is conditionally accepted for local development only.
- The schema candidate is unchanged. Migration 0074 is not approved.
- A future evidence-aware call log must carry its issued session id. A legacy log without that id stays Level 0.

### Not done

- No production acceptance, product change, or migration.

## 2026-12-08 — Calling privacy remediation

Branch: `phase-3c-1r-calling-privacy-remediation`.

### Recorded

- A missing or ambiguous native call-log read no longer becomes `no_answer`.
- Outgoing Android matching is required for the automatic duration read.
- `POST /api/locations/call-logs/bulk` persists nothing.
- No schema change and no migration 0074.

### Not done

- No escalation timer, call-attempt session, or device-evidence table.
- No production release.

## 2026-12-08 — Schema integrity corrections

Branch: `phase-3c-lead-escalation`.

### Recorded

- D-3C-13 approves positive-duration evidence only.
- The unapplied candidate keeps activation history, a delivery timestamp that survives inbox deletion, and one session link on `call_records`.

### Not done

- No migration file, schema edit, or product change.

## 2026-12-08 — Personal SIM schema candidate

Branch: `phase-3c-lead-escalation`.

### Recorded

- D-3C-09 through D-3C-12 are approved, including Mode B for a positive-duration outgoing device row.
- The unapplied SQL tag would be `0074_personal_sim_calling`.
- Zero-duration rows do not stop the timer in that candidate.

### Not done

- No migration file, schema edit, or product change.

## 2026-12-08 — Personal SIM calling architecture

Branch: `phase-3c-lead-escalation`.

### Recorded

- Primary calling is the executive's own SIM through the existing `tel:` dialer.
- Exotel is no longer the primary verification plan.
- A missing call-log row must not be treated as no-answer for escalation. The current classifier still does that, and the code was not changed.
- The timer stays unresolved by device evidence until management approves that trust level.

### Not done

- No product source, schema, dependency, or provider account change.

## 2026-12-08 — Exotel verification protocol

Branch: `phase-3c-lead-escalation`.

### Recorded

- Exotel's testing guide says there is no separate sandbox. A trial on the production API is the minimum later test, and it is not authorized.
- Verified receipt is the first authenticated qualifying read. An earlier callback is not backdated into that receipt.
- A From/To/time search does not attach a lost Call SID.
- The attempt cap in the protocol is 12. No account was created.

### Not done

- No harness, credential, call, schema file, or migration.

## 2026-12-08 — Hybrid calling architecture

Branch: `phase-3c-lead-escalation`.

### Recorded

- D-3C-08 keeps the existing call log and adds a separate verified channel.
- Exotel documentation was reviewed. No account was connected and no call was placed.
- Voice callbacks are not treated as proof. Customer-leg status has to come from an authenticated read.
- The revised SQL is provisional and is not migration 0074.
- Classification: PHASE 3C HYBRID ARCHITECTURE FINALIZED — PROVIDER CAPABILITY VERIFICATION REQUIRED.

### Not done

- No product source, schema file, provider SDK, or migration change.
- No Phase 3C.1V and no Phase 3C.2.

## 2026-12-08 — Phase 3C decisions and schema candidate

Branch: `phase-3c-lead-escalation`.

### Recorded

- D-3C-01 through D-3C-07 are approved, including Asia/Kolkata, Tuesday–Sunday 10:00–19:00, and the manager order.
- The only live `call_records` insert is `POST /api/calls/log`. A missing Android call-log read is posted as `no_answer`. Those rows are not verified attempts.
- A schema candidate keeps attempt sessions unverified. It is not migrated.
- Classification: PHASE 3C ARCHITECTURE BLOCKED — CONTACT EVENT PROVENANCE.

### Not done

- No product source, schema file, or migration change.
- No Phase 3C.2.

## 2026-12-08 — Phase 3C.1 escalation architecture

Branch: `phase-3c-lead-escalation`.

### Recorded

- Documentation-only plan for a 30-working-minute assignment-episode escalation.
- Existing inactivity SLA, tracking hours, contact tables, manager columns, and notifications were inspected.
- Recommended store is one schedule row and one escalation row per episode. It is not migrated.
- Classification: PHASE 3B CONDITIONALLY ACCEPTED — PHASE 3C.1 BUSINESS DECISION REQUIRED.

### Not done

- No product source, schema file, or migration change.
- No Phase 3C.2, push, merge, or deploy.

## 2026-12-08 — Phase 3B conditional development acceptance

Branch: `phase-3b-follow-up-management`.

### Recorded

- Management accepted the reconciliation at `f9b4c65c2c50e0b6db280627f692dcf7c5ce33ab` for local development.
- Classification: PHASE 3B CONDITIONALLY ACCEPTED FOR LOCAL DEVELOPMENT.
- Production release blockers and the migration 0073 mixed-version cutover stay open.
- No product source change.

## 2026-12-08 — Phase 3B evidence reconciliation

Branch: `phase-3b-follow-up-management`.

### Recorded

- A–Z is 26 identifiers. P and Q share one test. Both orders are recorded for the concurrency-sensitive cases.
- Concurrent successful round-robin allocation, the missing whitespace and `Approved v` constraint rows, and an exception-row lock wait were executed on the isolated database.
- Expiry-sensitive writes read `clock_timestamp()` after the lead and unresolved-exception locks.
- Classification in `phase-3b/25_PHASE_3B_FINAL_VERIFICATION_REPORT.md` is ready for conditional development acceptance. This is not management approval.

### Not done

- No new migration, Phase 3C, push, merge, or deploy.
- Production release blockers remain open.

## 2026-12-08 — Phase 3B acceptance evidence

Branch: `phase-3b-follow-up-management`.

### Implemented

- Exception inserts read `clock_timestamp()` after the lead and exception locks.
- An exception is refused when a future follow-up or eligible visit already covers the lead.
- Missed-visit updates lock the related leads before changing visit status.
- Web history shows remaining time, resolution reason, and actor. Mobile sends a whole-hour duration and shows the current exception.
- Concurrency scenarios A–Z and signed-in admin, manager, and agent sessions are in `phase-3b/25_PHASE_3B_FINAL_VERIFICATION_REPORT.md`.

### Not done

- No new migration, Phase 3C, push, merge, or deploy.
- Production release blockers remain open.

## 2026-12-04 — Phase 3B exception migration

Branch: `phase-3b-follow-up-management`.

### Implemented

- Migration 0073 on the isolated test database only
- Operational assignment episode maintenance and follow-up exception persistence
- Qualified and negotiation next-action enforcement

### Not in this change

- Full concurrency matrix A–Z, signed-in browser evidence, Phase 3C, push, merge, or deploy

## 2026-12-04 — Phase 3B assignment episode

Branch: `phase-3b-follow-up-management`.

### Recorded

- Management approved `leads.assignment_episode_id` in principle so history-less reassignment can rotate identity
- The revised migration SQL is proposed and was not executed

### Not in this change

- Schema, migration, exception persistence, Phase 3C, push, merge, or deploy

## 2026-12-04 — Phase 3B migration preflight

Branch: `phase-3b-follow-up-management`.

### Recorded

- Resolution and reason checks now reject unknown PostgreSQL results
- History-less A → B → A is recorded as a migration blocker. The history flag is unchanged

### Not in this change

- Schema, migration, exception persistence, Phase 3C, push, merge, or deploy

## 2026-12-04 — Phase 3B.1 schema candidate

Branch: `phase-3b-follow-up-management`.

### Recorded

- Management approved whole-hour exceptions from 1 to 168, server timestamps, and closes for status exit and soft delete
- The corrected `lead_follow_up_exceptions` SQL is proposed for approval and was not executed

### Not in this change

- Schema, migration, exception persistence, Phase 3C, push, merge, or deploy

## 2026-12-04 — Phase 3B.1 exact schema proposal

Branch: `phase-3b-follow-up-management`.

### Recorded

- Management approved a temporary follow-up exception for `qualified` and `negotiation`, with a 48-hour default and a 168-hour maximum
- The exact `lead_follow_up_exceptions` table is proposed and is not approved

### Not in this change

- Schema, migration, exception persistence, Phase 3C, push, merge, or deploy

## 2026-12-04 — Phase 3B follow-up enforcement

Branch: `phase-3b-follow-up-management`.

### Changed

- Qualified leads need a future follow-up or an upcoming scheduled visit when they are qualified and when a follow-up is completed
- Existing qualified leads missing that next action can be reviewed without blocking other workflows
- Exception text is rejected until a durable record is approved

### Not in this change

- Schema, Phase 3C, production deployment, or a new refresh rate-limit threshold

## 2026-12-04 — Phase 3A conditional development acceptance

Branch: `phase-3b-follow-up-management`, created from `6b10b5a9ddb3bd6833fc3746976a162fb74235bc`.

### Recorded

- Management accepted Phase 3A for continued local development only
- Production release blockers stay open, including refresh rate-limit policy and the misnamed Phase 3A screenshot frames

### Not in this change

- Production deployment, push, or merge

## 2026-12-03 — Phase 3A lead workspace implementation

Branch: `phase-3-lead-management`.

### Changed

- Site visit header and tab share one list query and show a load failure instead of zero visits
- Signed-in web cookies skip the anonymous IP rate limit
- Lead inbox summary metrics use the existing authorized counts
- Lead detail shows a customer overview and validates notes before save
- Activity timeline orders stored events
- Mobile site visits distinguish loading and errors from an empty list

### Not in this change

- Schema, Phase 3B, Phase 3C, round-robin, SLA math, status transitions, or manager visibility

## 2026-12-03 — Phase 3A acceptance closure

Branch: `phase-3-lead-management`.

### Recorded

- Phase 3B and Phase 3C policies for later batches
- Closure evidence that signed-in visual QA and volume benchmarks could not run

### Not in this change

- Phase 3B or Phase 3C implementation, schema, screenshots, or acceptance

## 2026-12-03 — Phase 3A lead duplicate visibility

Branch: `phase-3-lead-management`.

### Changed

- A duplicate phone 409 includes the existing lead id only when the caller may view that lead
- Management rulings for D-LEAD-01, D-LEAD-03, D-LEAD-04, D-COMM-03, and D-AI-02
- Phase 3B and Phase 3C remain proposals

### Not in this change

- Schema, round-robin, SLA math, status transitions, escalation, mandatory follow-up enforcement, deploy

## 2026-12-03 — Phase 3 lead management plan

Branch: `phase-3-lead-management` from `b604e5a`.

### Added

- Batch 3A implementation plan (not built)
- Batch 3B decision hold (D-LEAD-01, 03, 04, 05, 07, 08)

### Not in this change

- Application source, schema, Phase 4

## 2026-12-03 — Product roadmap registration

Branch: `docs/product-roadmap-registration` from `4e6acdc`.

### Added

- `docs/crm-development/product-roadmap/` — master requirements, approved decisions, module tracker, design standards, release blockers

### Not in this change

- Application source, schema, module implementation, push, deploy

## 2026-12-03 — Phase 2.1 consolidated baseline

Branch: `phase-2.1-consolidated-baseline` (merge of Phase 2 `4b6e040` and Phase 1C `e71ed77`).  
Report: `phase-2.1/05_PHASE_2_1_FINAL_REPORT.md`.

### Added

- Merge of dedicated Postgres advisory lock (`9843ca3`) into the product-planning history
- Lead notes contract test (`POST /api/leads/:id/notes`; unregistered `/activities` stays 404)
- Phase 2.1 reconciliation, regression, contract, CI, and decision docs
- Engineering Verification push trigger for this branch (workflow not executed)

### Not in this phase

- Product features, outbox schema, push, deploy, marketplace

## 2026-12-03 — Phase 2 product architecture (planning complete)

Branch: `phase-2-product-architecture` (from Phase 1C `8e9c5ea`).  
Report: `phase-2/20_PHASE_2_FINAL_REPORT.md`.

### Added

- Full CRM 2.0 product transformation plan under `docs/crm-development/phase-2/` (`00`–`20` + `PROGRESS.md`)
- Feature transform matrix, module PRDs, decision register, questionnaire, roadmap

### Not in this phase

- Application source, schema/migrations, feature implementation, push/merge/deploy, marketplace integration

## 2026-12-03 — Phase 1C staging and runtime verification (acceptance candidate)

Branch: `phase-1c-staging-and-runtime-verification` (from `280619d`).  
Report: `phase-1c/11_PHASE_1C_FINAL_REPORT.md`.

### Verified

- Full monorepo lint green (Biome ignores Expo `android`/`ios` build trees)
- Disposable DB `propninja_phase1c_test`: 73 migrations, 92 tables, seed OK
- API smoke on `:3011` — authz for locations/calling-data; lead create/dedupe; reports
- `docker-compose.phase1c.yml` + non-deploying `.github/workflows/verify-engineering.yml`
- Outbox decision documented (deferred)

### Blocked

- Windows Next standalone EPERM; CI not yet executed (needs push approval)
- Docker/WSL unavailable on workstation

### Not in this phase

- Product features, schema authorship, production deploy, marketplace

---

## 2026-12-03 — Phase 1B security and reliability (acceptance candidate with blockers)

Branch: `phase-1b-security-and-reliability` (from `218b69d`).  
Report: `phase-1b/20_PHASE_1B_FINAL_REPORT.md`.

### Added

- `SCHEDULER_MODE` (`auto` | `bullmq` | `legacy` | `disabled`) ownership plan (`schedulerMode.ts`)
- `runExclusiveJob` / `withJobExecutionLock` (Redis NX + ownership release, Postgres advisory fallback)
- Web `dashboard-paths.ts` shared session-gate prefixes (incl. `/locations*`, `/calling-data`)
- `.gitattributes` / `.editorconfig` LF policy
- Tests: scheduler mode, job locks, logger redaction, contact-pool authz, location/security audit authz, mobile API isolation

### Changed

- SLA breach, task-due, follow-up reminder, WhatsApp blaster, age-out, purge, tracking-health jobs run under exclusive locks
- `startBackgroundJobs` no longer starts overlapping legacy timers when BullMQ owns them
- Boot Google Ads / follow-up notification / report email jobs skipped when `SCHEDULER_MODE=disabled`
- Mobile `assertDevApiIsolation` refuses production URLs in automated tests regardless of override

### Security / privacy

- Portal webhook failures log `tokenFingerprint` (first 4 chars) instead of the token
- Logger redacts sensitive metadata keys

### Blocked on this workstation

- Repo-wide CRLF lint (renormalize pending approval)
- Web `next build` standalone symlink EPERM (verify on Linux CI)

### Not in this phase

- Schema/migrations, auth redesign, business-rule changes, deploy, Phase 1C

## 2026-12-03 — Phase 1A engineering baseline (accepted with blockers)

Branch: `phase-1a-engineering-baseline` (from `1a415e1`).  
Report: `phase-1a/13_PHASE_1A_FINAL_REPORT.md`.

### Added

- `.cursor/rules/00`–`09` persistent project rules
- `docs/crm-development/*` knowledge hub + phase-1a progress/final report
- Fail-closed DB guards (`assertSafeDatabaseTarget` + CLI/tests)
- Root `db:safety-check` / `db:safety-test`; wipe/seed wrappers
- Mobile `__DEV__` production API isolation

### Fixed

- Types Lead fixture tsc drift
- Mobile TypeScript/test baseline failures
- `@propninja/db` Biome CRLF on touched files
- CI disposable database `propninja_ci`

### Security / safety

- Wipe/seed: disposable DB name + live `current_database()`; cloud/staging/`NODE_ENV=production` never overridable
- Loopback alone insufficient (tunnel protection)
- `reset-admin` requires `CONFIRM_RESET_ADMIN=yes`

### Blocked on this workstation

- Full turbo lint (pre-existing CRLF)
- Web `next build` standalone symlink EPERM

### Not in this phase

- Auth redesign, scheduler hardening, schema/migrations, product features, deploy, Phase 1B
