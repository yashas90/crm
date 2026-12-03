# 08 — Site Visit Management PRD

## Current

VISIT-001 CRUD (list **RV**), VISIT-002 public token + `/sitevisit/[token]`, VISIT-003 GPS check-in zones, VISIT-004 reminders job, feedback table, Google Calendar optional (COMM-007). Web site-visits + mobile Visits stack.

## Business problem

Visits are the primary mid-funnel conversion event; confirmation, attendance evidence, and visit→booking credit must be trustworthy.

## Proposed

Customer confirmation (WA), calendar sync, employee reminders (outbox-aware), check-in + attendance verification (existing GPS — **no new attendance rules without D-VISIT-02**), builder acknowledgement, feedback, follow-up automation, repeat visits, visit-to-booking conversion metrics, sales credit evidence.

## Strategy

IMPROVE lifecycle and notifications; KEEP GPS semantics; NEW credit evidence after D-SALE-01.
