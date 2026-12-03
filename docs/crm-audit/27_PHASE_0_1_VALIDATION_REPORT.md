# 27 — Phase 0.1 Validation Report

**Date:** 2026-12-03  
**Commit:** `main` @ `1a415e1e303e6ae7631197ab0cb42f0b1a85da69`  
**Mode:** Analysis & verification only — **no application source changes**  
**Stack retention:** Approved (pnpm/Turbo, TS, Hono, Next 15, Expo 53, PG, Drizzle, Redis/BullMQ where appropriate, Railway/Vercel/EAS). No rewrite proposed.

---

## Executive verdict

Phase 0 discovery is **substantially correct** on architecture, modules, and risk themes. Operational verification remains **incomplete by design** (no servers started; no prod DB; no live messaging).

Phase 0.1 established a **reproducible engineering baseline**, replaced approximate counts with scripted inventory, produced a **traceable feature registry**, and corrected material audit errors — especially **table count (92 not 93)** and **JWT storage (HttpOnly, not localStorage)**.

---

## 1. Safety posture used

| Guard | Applied |
|-------|---------|
| No app source edits | Yes |
| No migrate / seed / wipe | Yes |
| No `pnpm dev` / API start (workers) | Yes |
| No prod DB connection | Yes — local loopback only classified |
| No live WA/SMS/email/calls | Yes |
| No lockfile / deploy / push | Yes |
| Mobile not started (remote API URL) | Yes |
| Isolated tests with cleared `DATABASE_URL`/`REDIS_URL` | Yes |

If Redis or remote DB had been wired into a process start, that path would have been aborted. Local API `.env` has **no** `REDIS_URL`; DB URLs are loopback.

---

## 2. Baseline (summary)

See **`28_ENGINEERING_BASELINE.md`**.

- Clean app tree; only untracked `docs/crm-audit/`  
- Node 22.19 / pnpm 9.15.9 / turbo 2.9.16  
- Local PG listening on 5432; web+api → local; mobile → remote URL  
- Safe command wins: API/Web/DB `tsc`; sample unit tests  
- Failures recorded: types package tsc (fixture), mobile tsc, db Biome CRLF, full lint turbo  

---

## 3. Verified counts

| Metric | Phase 0 | Phase 0.1 | Delta |
|--------|--------:|----------:|-------|
| Apps | 3 | 3 | — |
| Packages | 5 | 5 | — |
| Tables | 93 | **92** | −1 correction |
| Migrations | 73 | 73 | — |
| Web pages | ~68 | **68** | exact |
| Mobile screens | ~34 | **32** | −2 |
| API route files | ~47 | **47** | exact |
| Route mounts | ~40 | **48** | +8 clearer count |
| Method registrations | ~200+ unique | **364** regs / ~200+ unique still approximate | dual metric |
| Test files | (approx) | **227** | new exact |
| `it(` cases | (approx) | **1070** | new exact |
| Permissions | (catalog) | **112** | exact |
| Job source files | (list) | **21** | exact |
| Roles | 3 | 3 | — |

Script: `docs/crm-audit/scripts/count-inventory.mjs`.

---

## 4. Feature registry

See **`29_FEATURE_REGISTRY.md`**.

- Stable IDs: `LEAD-*`, `CALL-*`, `VISIT-*`, `SALE-*`, `AUTH-*`, `REPORT-*`, etc.  
- **72** IMPL, **8** PARTIAL, **10** MISSING, **1** STUB  
- No product feature marked VERIFIED WORKING this phase  

---

## 5. Architecture re-validation (high confidence)

```
Web (Next 15) / Mobile (Expo 53)
        │  HTTPS + cookies (web) / Bearer (mobile)
        ▼
Hono API  → middleware (IP, CSRF, mobile version, JWT, rate limit)
        │
        ├─ Drizzle → PostgreSQL
        ├─ Optional Redis → BullMQ (+ overlapping in-process jobs)
        └─ Integrations: Meta, WA, Twilio, Resend, R2, GCal, Google Ads, Expo push
```

Single-tenant org constant confirmed. Dual document mount (`/api/documents`) intentional (view vs CRUD). Health mounted at `/health` before CORS.

---

## 6. Security / permissions re-validation

| Topic | Phase 0.1 result |
|-------|------------------|
| Roles | `admin` \| `manager` \| `agent` |
| Permissions | 112 string definitions; admin bypass pattern |
| Web JWT | **HttpOnly** — Phase 0 S1 outdated (see `30_`) |
| Middleware gaps | Confirmed for locations + calling-data |
| Wipe scripts | Still Critical-class operational risk if mis-run |
| Demo auth | Local flag true; product path docs drift |

---

## 7. Background workers

**21** job modules. Orchestrator: `startBackgroundJobs.ts`.

- Always: Meta lead continuity; startup IP/rate clears; zero-duration reclassify  
- If BullMQ (`REDIS_URL`): durable queue + **still** starts overlapping in-process critical jobs  
- Else: full in-process timer set  

**Do not start API** for “job verification” without isolating DB and disabling outbound integrations.

Scheduled / interval jobs (representative): Meta pull/retry/subscribe, WA blaster, follow-ups, site-visit reminders, lead scoring, NA pool, SLA breach, age-out, lead purge, tracking purge/health, task due, approvals, leaderboard, report email, Google Ads poll (when enabled).

---

## 8. External integrations (code inventory)

| Integration | Code present | Live verified 0.1 |
|-------------|--------------|-------------------|
| Meta Lead Ads | Y | N |
| WhatsApp Cloud + Blaster | Y | N |
| Twilio SMS | Y | N |
| Resend email | Y | N |
| Cloudflare R2 | Y | N |
| Google Ads leads | Y (env present locally) | N |
| Google Calendar | Y | N |
| Portal webhooks | Y | N |
| Expo push | Y | N |
| Sentry | Y (deps/config) | N |
| Exotel / WATI / eSSL | N | — |

Count of **implemented** third-party integration surfaces: **10**. Missing strategic: Exotel, WATI/Gupshup, biometric HRMS.

---

## 9. Routes vs definitions

| Layer | Meaning |
|-------|---------|
| 68 `page.tsx` | Actual Next App Router pages |
| Middleware prefixes | Subset of dashboard URLs (gaps above) |
| 47 route files | Hono router modules |
| 48 mounts | Including aliases (`/webhook/whatsapp`, dual admin/documents) |
| 364 method regs | Includes nested router paths; not 1:1 with public URLs |

Unused / stub surfaces: self-register stub; brand package unused (Phase 0 still valid).

---

## 10. Command discovery matrix

| Goal | Command | 0.1 status |
|------|---------|------------|
| Inventory | `node docs/crm-audit/scripts/count-inventory.mjs` | Ran |
| Lint | `pnpm lint` | Ran — fail CRLF db |
| Unit API | `pnpm --filter @propninja/api test -- <pat>` | Ran sample PASS |
| Unit types/ui | filter test | Ran |
| API/Web/DB tsc | `exec tsc --noEmit` | Ran PASS |
| Mobile tsc | same | Ran FAIL |
| Integration/API full | needs DB | **Blocked** (avoid mutate) |
| Web build | `pnpm --filter @propninja/web build` | Not run |
| Mobile export | EAS | Not run |
| Schema migrate check | `pnpm db:migrate` | **Forbidden** |
| Schema consistency | compare migrations↔schema offline | Migrations=73, tables=92; live DB drift unknown |

---

## 11. Errata pointer

Full contradiction list: **`30_CONTRADICTIONS_AND_CORRECTIONS.md`**.

---

## 12. Recommended next phase (approval required)

Still **not** an implementation mandate:

1. Commit audit docs when approved  
2. P0 hardening backlog (wipe guards, middleware prefixes, single-scheduler design) — code only after approval  
3. Authorized staging + isolated docker Compose for full `check:ci`  
4. Re-scope security backlog (HttpOnly done; CSRF/XSS residual)  
5. Optional read-only prod metrics for call-report SLA  

---

## 13. Artifacts produced this phase

| File | Purpose |
|------|---------|
| `27_PHASE_0_1_VALIDATION_REPORT.md` | This report |
| `28_ENGINEERING_BASELINE.md` | Git/env/toolchain/commands |
| `29_FEATURE_REGISTRY.md` | Feature IDs |
| `30_CONTRADICTIONS_AND_CORRECTIONS.md` | Errata |
| `scripts/count-inventory.mjs` | Reproducible counts |
| Updates to `AUDIT_PROGRESS.md`, `00_*`, `11_*` | Point to corrections |

**Application source modified:** No.
