# Changed files and impact

## Code

- `apps/api/src/lib/duplicateLeadError.ts` — 409 body helper
- `apps/api/src/lib/duplicateLeadError.test.ts` — authorized and hidden id
- `apps/api/src/services/leadService.ts` — duplicate error carries the existing id internally
- `apps/api/src/routes/leads.ts` — create and update 409 responses
- `apps/web/src/components/leads/lead-form.tsx` — message and optional link
- `apps/mobile/src/screens/LeadCreateScreen.tsx` — message and optional navigation

## Behavior

Round-robin, phone identity, SLA, `lead_status`, notes path, and list filters are unchanged. Callers who cannot view the existing lead still cannot open it from the error.

## Docs

Decision register, approved-decisions hub, feature-registry pointer, changelog, tracker, and `docs/crm-development/phase-3/`.

No migration. No new dependency. No customer send.
