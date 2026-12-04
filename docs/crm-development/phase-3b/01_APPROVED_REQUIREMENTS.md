# Approved requirements

Phase 3B.1 records a later policy. The list below is what the shipped code implements. Covered statuses now include `negotiation`, exceptions have a 48-hour default and a 168-hour maximum, and a dedicated table is approved in principle. The exact schema is not approved, and this code was not changed. See `04_SCHEMA_AND_POLICY_DECISIONS.md`.

Management authorized these rules for local Phase 3B development:

1. Lead allocation stays round-robin.
2. Duplicate phone rules stay a 409 rejection. Records are not merged.
3. The existing first-contact SLA stays. The 30-minute manager escalation is Phase 3C and was not built.
4. An active qualified lead is a row whose `lead_status` is `qualified`.
5. Enforcement runs when a create or update results in `qualified` from another status, and when a follow-up is completed on a `qualified` lead.
6. An upcoming site visit counts when its status is `scheduled` or `reminder_sent`, it belongs to that lead, and its start is strictly after server time.
7. A sales executive may submit an exception reason. Manager approval was not added.
8. Existing qualified leads without a next action are identified for review. Unrelated updates are not blocked.
9. Ownership and manager visibility stay on the existing assignment scope.
10. Site-visit confirmation stays manual.
11. No new database schema is approved.

The shipped code does not treat `negotiation` as covered. Phase 3B.1 policy does. That code change waits for exact schema approval.

A time equal to server now is not a future follow-up and is not an upcoming visit.
