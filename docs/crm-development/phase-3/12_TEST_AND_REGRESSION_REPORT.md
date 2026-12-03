# Test and regression report

Commands were run on this machine after the duplicate-response change. Full API, web, and mobile suites were not run.

| Command | Exit | Result |
|---------|------|--------|
| `pnpm --filter @propninja/api exec vitest run src/lib/duplicateLeadError.test.ts` | 0 | 2 passed |
| `pnpm --filter @propninja/api exec vitest run src/routes/leads.notes.contract.test.ts src/lib/leadPhone.test.ts` | 0 | 6 passed |
| `pnpm --filter @propninja/api exec vitest run src/lib/schedulerMode.test.ts src/lib/jobExecutionLock.test.ts` | 0 | 12 passed |
| `pnpm --filter @propninja/api exec tsc --noEmit` | 0 | Pass |
| `pnpm --filter @propninja/web exec tsc --noEmit` | 0 | Pass after removing a stale `.next` type for `/design-preview`, which is not on this branch |
| `pnpm --filter @propninja/types exec tsc --noEmit` | 0 | Pass |
| `pnpm --filter @propninja/db exec tsc --noEmit` | 0 | Pass |
| `pnpm --filter @propninja/mobile exec tsc --noEmit` | 0 | Pass |
| `pnpm lint` | 0 | 7 tasks successful. Web lint reported 44 existing warnings |

Not executed: full `pnpm test`, web Vitest, mobile Jest, API integration tests that need PostgreSQL, database safety script, and a signed-in browser pass.

No test was weakened.
