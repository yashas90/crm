# Existing lead implementation map

| Area | Where | Class |
|------|-------|-------|
| Web list | `apps/web/src/app/(dashboard)/leads/leads-page-view.tsx` | Existing and reusable |
| Web filters and scopes | `leads-scope.ts`, `leads-url-filters.ts`, `LeadsListFilters` | Existing and reusable. My, new, active, and overdue scopes already exist |
| Web detail | `leads/[id]/page.tsx`, `lead-activity-timeline` | Existing and reusable |
| Web notes | `lead-note-modal.tsx` posts `{ text }` and disables the button while saving | Existing and reusable |
| Web create | `lead-form.tsx` | Improved: authorized duplicate link |
| Mobile list and detail | `LeadsScreen`, `MyLeadsScreen`, `LeadDetailScreen` | Existing and reusable |
| Mobile create | `LeadCreateScreen.tsx` | Improved: authorized duplicate navigation |
| API | `routes/leads.ts`, `leadService.ts` | Existing list, counts, notes, follow-ups, assign |
| Duplicate | `findLeadByPhone`, `LeadDuplicatePhoneError`, `phone_key` | Existing rule. Response body improved |
| Assignment | `assignmentRules.ts`, `leadAssignmentService.ts` | Existing. Not changed |
| Status | `leads.lead_status`, `lib/leadStage.ts` | Existing. Not merged with pipeline stage |
| SLA | `slaService.ts` | Existing. Not changed |
| Permissions | `canViewLead`, `canEditLead`, `canExportLeads` | Existing |
| Tasks | `nextFollowupAt` and task routes | Existing. Not a second follow-up table |
| Notifications | Internal assignment notifications | Existing. No new customer send |
| Tests | notes contract, follow-up, assignments, counts, lead phone | Existing, plus duplicate response unit test |

Blocked: mandatory follow-up enforcement and 30-minute escalation. Both need operational approval. Escalation dedupe may need a schema change.
