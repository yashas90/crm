# Lead detail and timeline

Detail uses `GET /api/leads/:id` and shows name, masked contact, `leadStatus`, owner, source, project, requirements already stored on the lead, created time, last activity, and next follow-up.

The timeline reads stored activities, calls, notes, and site visits already returned for that lead. It does not invent assignment or status events when the activity row is absent. Assignment history remains `GET /api/leads/:id/assignments` where that route already exists.

Quick actions stay the existing call, note, follow-up, status update, project link, site visit, and assign actions. Permissions stay `canEditLead` and `canAssignLead`. No new status transition was added.

Notes: the composer posts `{ text }` to `POST /api/leads/:id/notes`. The save button stays disabled while the request is in flight. The Phase 1C 404 was the wrong path and is not a defect.

Limitation: a complete historical timeline exists only for event types the current tables store. This phase does not add an event table.
