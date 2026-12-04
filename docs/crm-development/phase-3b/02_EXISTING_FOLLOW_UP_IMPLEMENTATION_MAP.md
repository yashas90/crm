# Existing follow-up implementation map

There is no second follow-up table and no teams table. Phase 3B uses the existing fields.

| Question | Authoritative source |
|----------|----------------------|
| Active qualified lead | `leads.lead_status = 'qualified'` |
| Current next follow-up | `leads.next_followup_at` and `leads.follow_up_count` |
| Follow-up completion | `PATCH /api/leads/:id/follow-up` with `markComplete`. The handler increments `follow_up_count` and inserts `lead_activities.type = 'follow_up'` |
| Upcoming scheduled site visit | `site_visits` for the same lead, status `scheduled` or `reminder_sent`, start after now. Start prefers `scheduled_at`, otherwise `visit_date` and `visit_time` in `Asia/Kolkata` |
| Recorded exception | No approved column. `notes`, `custom_fields`, `close_reason`, and `site_visits.next_action` are not exception records |
| Responsible executive | `leads.assigned_to` |

Qualification is a transition of `lead_status` to `qualified` through `createLead` or `updateLead`. Creating a lead from the contact pool still inserts `lead_status = 'new'`. That path is not qualification.

Eligible visit statuses reuse the existing still-scheduled pair used by overdue check-in: `scheduled` and `reminder_sent`. `cancelled`, `completed`, `no_show`, `checked_in`, `in_progress`, and `rescheduled` are not upcoming scheduled visits. `confirmed_by_client` is unchanged.

Completion of a follow-up on `new`, `contacted`, `negotiation`, `won`, `lost`, `not_interested`, or `dropped` keeps the previous write behavior, except a repeated completion of the same next timestamp is rejected.

The shared helper is `isEligibleUpcomingVisit` in `packages/types/src/siteVisitTracking.ts`. The API decision helper is `apps/api/src/lib/nextActionRequirement.ts`.
