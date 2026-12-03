# 15 — Windows and CI Build Report

## Failure (reproduced 2026-12-03)

Command: `pnpm --filter @propninja/web build` (cwd repo root)  
Exit: **1**

Compile, typecheck, and static generation (68/68) succeeded. Failure during standalone trace copy:

`EPERM: operation not permitted, symlink '...\node_modules\.pnpm\react@18.3.1\...' -> '...\apps\web\.next\standalone\...\react'`

This is a **workstation filesystem** limitation (Windows symlink privilege / Developer Mode), not a production Linux defect.

## Policy

- Do **not** disable `output: "standalone"` solely for Windows convenience.
- Do **not** auto-change OS permissions.
- Supported verification: existing GitHub Actions `ubuntu-latest` CI (`pnpm build`) and/or WSL if already available.

## CI

`.github/workflows/ci.yml` already runs lint/test/build on Linux. Phase 1B does not push workflow changes. Local Windows build may remain blocked — document as engineering blocker if unreproducible on Linux CI.

## Required verification steps

1. Push/PR on GitHub **only when management authorizes** (Phase 1B forbids push by default).
2. Confirm `lint-test-build` job green for web production build.
3. Optionally enable Windows Developer Mode for local symlink-capable standalone builds.
