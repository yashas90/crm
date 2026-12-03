# 17 — Changed Files and Impact

| Path | Impact |
|------|--------|
| `apps/web/src/lib/dashboard-paths.ts` | Session-gate prefixes |
| `apps/web/src/middleware.ts` | Uses shared paths |
| `apps/web/src/lib/dashboard-paths.test.ts` | Regression |
| `apps/api/src/lib/schedulerMode.ts` | Ownership plan |
| `apps/api/src/lib/schedulerMode.test.ts` | Tests |
| `apps/api/src/jobs/startBackgroundJobs.ts` | No dual overlap |
| `apps/api/src/lib/jobExecutionLock.ts` | Distributed locks |
| `apps/api/src/lib/jobExecutionLock.test.ts` | Tests |
| `apps/api/src/jobs/*` (overlap + WA + followup) | Exclusive execution |
| `apps/api/src/index.ts` | Disable boot jobs |
| `apps/api/src/lib/logger.ts` | Redaction |
| `apps/api/src/lib/logger.test.ts` | Tests |
| `apps/api/src/routes/integrationsPortal.ts` | Token log scrub |
| `apps/api/src/routes/contactPoolAuthz.test.ts` | Authz tests |
| `apps/api/src/routes/locationRoutes.test.ts` | Authz tests |
| `apps/api/src/__tests__/securityAudit.test.ts` | Locations/calling |
| `apps/mobile/src/lib/apiBaseUrl.ts` | Test isolation |
| `apps/mobile/src/lib/__tests__/apiBaseUrl.test.ts` | Tests |
| `.gitattributes` / `.editorconfig` | LF policy |
| `.cursor/rules/05-web-development.mdc` | Docs |
| `docs/crm-development/phase-1b/*` | Evidence |
| Hub docs (KNOWN_ISSUES, etc.) | Status updates |

No schema/migrations/dependency upgrades.
