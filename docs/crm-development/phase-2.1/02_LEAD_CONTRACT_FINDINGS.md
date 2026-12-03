# 02 — Lead Contract Findings

## D1 — Lead notes 404

**Classification: smoke-test used a path the API does not register. The product endpoint works.**

| Item | Evidence |
|------|----------|
| Registered route | `POST /api/leads/:id/notes` in `apps/api/src/routes/leads.ts` |
| Body | `{ text: string }` min length 1 (`addNoteBodySchema`) |
| Authz | `loadLeadForEdit` → `canEditLead` (admin/manager with permission, or assigned agent) |
| Persistence | `leadService.addNote` → `leadActivities` type `note` |
| Success | HTTP 201 `{ ok: true, data: activity }` |
| Web client | `apps/web/src/hooks/use-leads.ts` posts `/api/leads/${leadId}/notes` |
| Mobile client | `apps/mobile/src/hooks/use-leads.ts` posts the same path |
| Integration | `apps/api/src/__tests__/integration.test.ts` `addLeadNote` expects 201 (DB-gated) |
| Missing paths | No `POST /api/leads/:id/activities` and no `GET /api/leads/:id/notes` |

Phase 1C LEAD-R4 posted generic “notes/activities” paths and recorded 404. That matches an unregistered route, not a broken product handler.

Contract test added: `apps/api/src/routes/leads.notes.contract.test.ts` (201 on `/notes`, 404 on `/activities`, 400 on empty text). **3 passed.**

No lead-notes redesign. No new lead feature.

## D2 — Lead status vs stage

**Classification: dual fields. Smoke likely read a property that list/detail DTOs do not expose as `status`.**

| Layer | Contract |
|-------|----------|
| Database | `leads.lead_status` (`leadStatus`) — checked enum: `new`, `contacted`, `qualified`, `negotiation`, `won`, `lost`, `not_interested`, `dropped`. Default `new`. |
| Database | `leads.pipeline_stage` (`pipelineStage`) — nullable text. Comment lists a parallel spec set (`site_visit_scheduled`, `closed_won`, …). Indexed. **Not** the check constraint used by reports. |
| Shared type | `Lead.leadStatus` (`packages/types`). Create body may send `leadStatus`. |
| List / detail API | Rows expose `leadStatus`, not a top-level `status`. |
| Follow-up helper | `getUpcomingFollowups` maps `status: row.leadStatus` — the one place named `status`. |
| Alias helper | `normalizeLeadStatusInput` / `normalizeLeadStageInput` fold display labels (“Site Visit”, “Booked”) onto **lead status** slugs. Stage input is not a second enum. |
| Reports / counts | SQL filters `leads.leadStatus` only (`leadService` stage counts, active/NA/SLA). |
| Web / mobile | Display and filters consume `leadStatus`. Kanban (SALE-001) is a separate UI over stages/statuses — product language still needs D-LEAD-01. |

Phase 1C LEAD-R3 observed an empty `status` after PATCH because the client read `status` (or `data.lead.status`) while the DTO field is `leadStatus`. That is a client-contract mismatch, not evidence that status transitions failed.

**No status transition or business rule was changed.**

Authoritative sales state for calculations remains `lead_status`. `pipeline_stage` is optional presentation/kanban metadata until management answers D-LEAD-01.
