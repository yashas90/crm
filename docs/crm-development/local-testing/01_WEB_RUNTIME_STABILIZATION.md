# Isolated web runtime

Measured on 3 December 2026 on branch `phase-3-lead-management`. This note covers the local Next.js process only. It does not change PostgreSQL, the pagefile, or product behavior beyond the call-chart import split described below.

## Confirmed failure

The isolated web process died because Windows had almost no committed memory left, and the dev server then tried to allocate more.

Installed RAM is 24,465 MB. At the first inventory, 4,200 MB of physical memory was free, but committed memory was 39,147 MB of a 40,849 MB limit (1,702 MB free). Node could not grow its heap. The pagefile is `C:\pagefile.sys`, allocated 16,384 MB, and it was not full (peak usage 2,678 MB). It was not changed.

Three launches showed the same constraint in different messages:

| Launch | Configuration | Result |
| --- | --- | --- |
| Webpack, default heap | No process-local `NODE_OPTIONS` | `/login` compile failed with `JavaScript heap out of memory` and `Array buffer allocation failed`. Working set was about 460 MB when the process died. |
| Turbopack, 4,096 MB heap | `next dev --turbo` | Failed before a useful compile. Turbopack does not apply the webpack `extensionAlias` in `apps/web/next.config.mjs`, so `packages/types/src/api/*.js` imports did not resolve. A later allocation of 2,424,832 bytes also failed. |
| Webpack, 4,096 MB heap | Shared `.next` cache | `/login` compiled in 9.5 s (2,754 modules), `/` in 1.4 s (2,948 modules), and `/leads` in 1.4 s (3,123 modules). Compiling `/leads/[id]` then exited with `Fatal process out of memory: Zone`. |

A 4,096 MB heap reservation made the commit shortage worse. An 8 GB heap, the rough starting point for a 24 GB machine, does not fit beside Cursor, the API, PostgreSQL, the browser, and the other Next.js process already listening on port 3000.

After that 4,096 MB process was stopped, free commit was 2,864 MB. The next attempt used a 2,048 MB heap but still loaded the shared webpack pack cache. Lead detail HTML was produced, then webpack logged `Caching failed for pack: RangeError: Array buffer allocation failed` and the process exited. Commit free at that point was about 1,268 MB.

User and machine `NODE_OPTIONS` are unset. Cursor's own helpers already use a 3,072 MB heap. Those processes were not changed.

## Machine inventory

| Item | Measured value |
| --- | --- |
| Physical RAM | 24,465 MB installed |
| CPU | AMD Ryzen 7 5700X, 8 cores, 16 logical processors |
| Pagefile | `C:\pagefile.sys`, allocated 16,384 MB, current usage 1,173 MB, peak 2,678 MB |
| Disk free | C: 381.1 GB, D: 231.7 GB |
| Node.js | v22.19.0 |
| pnpm | 9.15.9 |
| Next.js | 15.3.9 |
| System `NODE_OPTIONS` | Unset for the process, the user, and the machine |

The other Next.js listener on port 3000 was left running. Its `.next` directory was about 1 GB and was not deleted. PostgreSQL on ports 5432, 5433, and 5434 was left running. The API on port 3012 was left running.

## Changes

`scripts/local-testing/start-web.ps1` now:

- Stops at a duplicate isolated server instead of launching another one.
- Refuses port 3010 when some other process owns it.
- Sets `NODE_OPTIONS=--max-old-space-size=2048` only in that process.
- Sets `ISOLATED_WEB_DEV=1` and `NEXT_PUBLIC_API_URL=http://127.0.0.1:3012`.
- Starts webpack dev with `--disable-source-maps`. It does not use Turbopack.
- Appends sanitized lines to `D:\Development\PostgreSQL\CRM-Test\logs\web-dev.log`.

`apps/web/next.config.mjs` uses those flags only when `ISOLATED_WEB_DEV=1`:

- `distDir` is `.next-isolated`, so this server does not read or write the shared `.next` cache.
- Webpack filesystem cache is off, so the pack buffer that killed the previous process is not allocated.

`.next-isolated` is gitignored. `apps/web/tsconfig.json` includes `.next-isolated/types/**/*.ts` so Next.js can find the generated types for that directory. The port 3000 server keeps `.next` and its cache.

The lead detail page no longer pulls `recharts` into the first compile of the calls table. The activity chart lives in `apps/web/src/components/leads/lead-calls-chart.tsx` and is loaded with `next/dynamic` when that tab is opened. The table component is unchanged in behavior.

## Compilation and memory

One webpack server was started with the configuration above. Ready time was 8 s.

| Route | Compile | Document response |
| --- | --- | --- |
| `/` | 12.4 s, 2,967 modules | 200 in 13.3 s |
| `/leads` | 2.2 s, 3,124 modules | 200 in 2.7 s |
| `/leads/[id]` | 4.9 s, 4,250 modules | 200 in 6.2 s |
| `/login` | 803 ms, 4,272 modules | 200 in 1.1 s |

Five later rounds of `/`, `/leads`, and `/leads/[id]` stayed on the same process. Warm responses were mostly 170–330 ms. One detail response was 1.35 s while a small recompile of 4,789 modules finished. Every response in those rounds was HTTP 200.

Peak working set of the isolated web process (pid 5116) was 1,425 MB. After the signed-in session it was 1,199 MB working set and 1,248 MB private. The earlier 4,096 MB launch did not survive lead-detail compilation, so it has no stable peak to compare. Its last observed working set before the Zone failure was the process that had already compiled the list at roughly the same module count and then died.

Commit charge during the signed-in session reached about 39,953 MB of 40,849 MB. After other processes released memory it was 33,007 MB used and 7,842 MB free, with 4,636 MB of physical memory free. The web process was still listening.

## Runtime verification

The browser session used `http://127.0.0.1:3010` and the synthetic seeded accounts. The API remained `http://127.0.0.1:3012` and `GET /health` stayed 200.

Administrator:

- Login reached the dashboard as PropNinja Admin.
- The dashboard showed follow-up reminders and the Horizon Heights site visit for 10 December 2026 at 11:00 am.
- The lead list rendered, including Sneha Nair.
- Lead detail rendered Sneha Nair, notes, the follow-up panel, and the booked-visit line.
- Vikram Desai's detail showed the next follow-up as 3 December 2026, 6:12 pm.
- Creating a lead with an existing phone showed "Lead with this phone already exists" and a link to that lead. The link opened the existing lead.

Manager (`manager@demo.propninja`):

- Login reached the dashboard as Demo Manager.
- The lead list showed All Leads 100 and Team 100.
- Lead detail for Sneha Nair rendered, with Assign, Edit, and Log a call available.

Agent (`agent1@demo.propninja`):

- Login reached the dashboard as Agent One.
- The agent's own lead list returned 34 leads. Opening one rendered Sneha Nair with Edit and Log a call.
- Opening another agent's lead id showed "Lead not found."
- Creating a lead with that other phone returned HTTP 409 `LEAD_DUPLICATE_PHONE` and the message "Lead with this phone already exists". The response did not include `existingLeadId`.

The same web process served every one of those navigations. From process start at 13:03:02 UTC it stayed up through the browser session and the verification commands below.

## Verification commands

API TypeScript was not run. No API source file changed.

| Command | Exit |
| --- | --- |
| `pnpm --filter @propninja/web exec tsc --noEmit` | 0 |
| `pnpm --filter @propninja/web test -- lead` | 0 (13 files, 50 tests) |
| `pnpm --filter @propninja/api test -- duplicateLeadError leads.notes leads.followup leadMasking resolveLeadIdByPhone` | 0 (5 files, 13 tests) |
| `node scripts/assert-safe-database-target.test.mjs` | 0 (21 tests) |
| `pnpm --filter @propninja/mobile exec jest --ci src/lib/__tests__/apiBaseUrl.test.ts` | 0 (6 tests) |
| `pnpm lint` | 0 (7 tasks successful; existing Biome warnings, no fixes applied) |

The API lead tests are mocked route tests. `DATABASE_URL` was unset in that shell, so they did not open the disposable database or the existing one.

## Remaining limitations

- Commit headroom on this machine is still the limit. Do not raise the isolated heap above 2,048 MB unless a fresh measurement shows several gigabytes of free commit after Cursor, PostgreSQL, the API, and the port 3000 server are accounted for.
- The Site Visits tab on Sneha Nair's detail rendered "0 visit(s) for this lead" and "No site visits scheduled yet." The same page header and notes showed the 10 December 2026 visit, and `GET /api/site-visits?leadId=...` returned one item. That list mismatch was not part of the compile failure and was not changed here.
- Port 3000 is a separate dev server using the shared `.next` directory. Stopping it was out of scope.
- The pagefile was not changed.

## Startup

From the repository root, with the test cluster and API already up:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\local-testing\start-web.ps1"
```

The script prints `heap_mb=2048`, `source_maps=disabled`, `webpack_cache=off`, and `dist=.next-isolated`. If port 3010 is already this server, it prints the existing pid and exits. `scripts\local-testing\stop-apps.ps1` stops only the isolated API and web listeners.

Do not start a second web server, and do not switch this app to Turbopack.
