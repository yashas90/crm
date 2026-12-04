# Phase 3B progress

- Branch: `phase-3b-follow-up-management`, from the accepted Phase 3A commit.
- Next-action enforcement for `qualified` leads: implemented for future follow-ups and upcoming visits.
- Review filter and count: implemented. No new index.
- Exception policy: approved, including `negotiation`, whole hours 1 to 168, default 48, and closes for reassignment, follow-up, visit, status exit, and soft delete. SQL candidate: `15_FINAL_SCHEMA_APPROVAL_CANDIDATE.md`. Not migrated.
- Web follow-up panel, edit hint, and inbox review control: implemented.
- Mobile: requirement text on the existing follow-up card. No native runtime.
- Tests and the isolated admin, manager, and agent session notes: `09_TEST_AND_RUNTIME_EVIDENCE.md`.
- Classification: PHASE 3B MIGRATION PREFLIGHT BLOCKED — ASSIGNMENT EPISODE FRESHNESS. Check constraints in the candidate are corrected. A history-less A → B → A cannot be distinguished from the original episode without changing history reads or adding a column. The migration is not approved to run.
- Phase 3C: not started.
