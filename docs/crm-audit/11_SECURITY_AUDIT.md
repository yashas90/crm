# 11 — Security Audit (Non-destructive)

Cross-checked with pre-existing `docs/SECURITY.md`, `docs/pre-launch-security.md`, and code inspection. **No active attacks.**

## Findings

| ID | Severity | Finding | Evidence | Impact | Remediation |
|----|----------|---------|----------|--------|-------------|
| S1 | Medium *(was High; Phase 0.1)* | XSS can still abuse cookie session (`credentials:include`) + forge CSRF header; **JWT is HttpOnly**, not in localStorage | `apps/web/src/lib/auth.ts` `getToken()→null`; `apiClient` uses cookies | Session abuse without stealing JWT string | CSP + cookie flags audit; keep CSRF; treat prior “move to HttpOnly” as **done** |
| S2 | High | Dual job runners may amplify side effects | `startBackgroundJobs` | Duplicate notifications/sends | Single scheduler source of truth |
| S3 | Medium | Middleware omits cookie gate for `/calling-data` & `/locations*` | `apps/web/src/middleware.ts` | Unauthenticated shell access if layout not strict | Add prefixes to `DASHBOARD_PREFIXES` |
| S4 | Medium | Document view pre-auth | Route mount order | IDOR if IDs guessable | Signed URLs only; authz checks |
| S5 | Medium | Portal webhook without org_id | Schema | Cross-tenant confusion if multi-org ever enabled | Scope tokens to org |
| S6 | Medium | Secrets in env; wipe/seed scripts dangerous | `scripts/wipe-production-db.ts` | Accidental prod wipe | Guardrails + confirm prompts + CI deny |
| S7 | Medium | `ALLOW_DEMO_AUTH` docs drift | CLAUDE.md vs auth.ts | Misconfigured ops expectations | Align docs; remove dead flag or wire safely |
| S8 | Low | CSRF relies on custom header for cookie auth | csrf middleware | Adequate for SPA; verify all cookie clients send header | Audit mobile webviews |
| S9 | Low | Rate limit fail-open if Redis errors | rateLimitStore | Abuse under Redis outage | Fail closed for login/webhooks |
| S10 | Informational | No 2FA | — | Account takeover via password | Optional TOTP for admins |
| S11 | Informational | Call recordings N/A | — | — | Privacy policy still covers call metadata/GPS |
| S12 | Informational | Dependency CVEs | Not scanned this session | Supply chain | Run `pnpm audit` in controlled CI |

## Positive controls (VERIFIED)

- bcrypt password hashing
- JWT verify with jose
- Token blocklist / refresh sessions
- Meta webhook signature support when secrets set
- Mobile min version gate (426)
- Security headers middleware
- Login history / security alerts admin tools
- Export security helpers
- Certificate pinning docs for mobile (`docs/CERTIFICATE_PINNING.md`)

## Privacy

GPS, call logs, personal phones: retention via tracking purge jobs. Access restricted by role. **RUNTIME UNVERIFIED** retention effectiveness.
