# 14 — Lint and Line Endings Report

## Controls added

- `.gitattributes` — `* text=auto eol=lf`; Drizzle migration trees marked `-text` to protect checksums
- `.editorconfig` — LF defaults; migration paths unset

## Intent

Cross-platform LF normalization without rewriting historical migration bytes or disabling Biome rules.

## Verification

Record exact `pnpm lint` exit code in `16_COMPLETE_REGRESSION_REPORT.md` after run.

If working-tree CRLF remains on tracked files, a separate mechanical `git add --renormalize .` commit may be required (not mixed with security commits).
