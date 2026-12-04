# Security and authorization

Phase 3B does not change authentication, the HttpOnly cookie, CSRF, role names, or rate-limit thresholds.

Verified behavior that this phase leaves in place:

- A presented access token is classified only when verification succeeds. A present but invalid cookie or bearer still uses the anonymous IP bucket.
- Login, refresh, and authenticated user limits are unchanged. Refresh still has no dedicated limiter. That remains a release blocker.
- Endpoint limits for lead create, lead patch, calls, writes, the Meta webhook, document upload, and the portal token are unchanged.
- `loadLeadForEdit` still returns the existing not-found response when an agent does not own the lead. The follow-up route uses that helper, so another executive's follow-up is not completed.
- List scope still forces an agent to owned leads and leaves manager and admin organization-wide.
- A visit or follow-up id from another lead is not accepted as this lead's next action. The visit lookup is filtered by the authorized lead id.
- `exceptionReason` is never persisted, including for a user who can edit the lead.

Route tests cover a qualified create that fails before assignment, an agent follow-up on another owner's lead, and a manager review query that is not assigned to one user. They do not replace a live session.
