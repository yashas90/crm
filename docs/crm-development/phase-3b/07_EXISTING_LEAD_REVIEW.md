# Existing lead review

The review set is qualified leads whose `next_followup_at` is null or not after the server time, and that have no upcoming `scheduled` or `reminder_sent` visit. The SQL is `missingQualifiedNextActionSql` in `leadService`. It uses the existing `site_visits_lead_id_idx` path through `lead_id`. No new index was added.

`GET /api/leads?missingNextAction=true` applies that predicate after the existing assignment scope. An agent is forced to `assignedTo` of the signed-in user. A manager or admin is not. The stage-count query uses the same list scope and adds `needsFollowUpReview` with a count query. The web inbox does not download the full lead table to calculate it.

The review does not create follow-ups, change statuses, assign leads, or send messages. A lead that is only missing a next action can still be opened, noted, and edited as long as the edit does not newly qualify it or complete a qualified follow-up without a next action.

The web control is "Needs next action". The missing-action reason shown by the filter is the absence of a future follow-up and an upcoming scheduled visit. The list still shows the lead, the assigned executive, and the current status through the existing columns.
