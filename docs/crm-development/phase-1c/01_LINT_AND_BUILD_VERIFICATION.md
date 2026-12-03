# 01 — Lint and Build Verification

## Lint

**Root cause of Phase 1B “CRLF” monorepo failure on this tree:** `@propninja/mobile` Biome was scanning generated `android/` build intermediates. Root ignore `apps/mobile/android` did not match paths when lint ran with cwd `apps/mobile`.

**Fix:** `packages/config/biome.json` now ignores `android`, `**/android/**`, `ios`, `**/ios/**`, and sets `ignoreUnknown: true`.

**Result:** `pnpm lint` → **exit 0** (warnings only; 7/7 packages). Re-run in the final pass was a turbo cache hit, still exit 0. Web lint reported 44 warnings (`noArrayIndexKey`, `useExhaustiveDependencies`). No error diagnostics.

Line-ending policy (`.gitattributes` LF + migration `-text`) retained. No mechanical renormalize commit required on this clean tree — Biome reported no CRLF-driven format failures after the ignore fix.

## Web standalone build

Local Windows: compile + SSG pass; standalone symlink copy fails with `EPERM` (Phase 1B reproduced).

**Supported verification:** `.github/workflows/verify-engineering.yml` on `ubuntu-latest` validates `apps/web/.next/standalone` after `pnpm --filter @propninja/web build`.

**CI cannot be marked green until the workflow actually runs** (requires push/PR approval).

## Mobile

`tsc --noEmit` and Jest subsets run locally. Expo export / EAS not claimed without CI run. No emulator install authorized.
