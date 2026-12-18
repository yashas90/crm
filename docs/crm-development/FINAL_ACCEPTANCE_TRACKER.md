# Final acceptance tracker

## Release — 18 Dec 2026 — Android 1.0.54

Android 1.0.54 / versionCode 55 is the employee release.

- APK: `C:\Users\Admin\Desktop\PropNinja-CRM-2.0-v1.0.54.apk`
- Size: 35,418,494 bytes
- SHA-256: `46C88AF7CBB5D79DAE2F9FF27731B53A2C7D1F7D94B630DDCC2AA7A8226F8800`
- Certificate SHA-256: `3f3f3e61d6b19662461ff7a34dbd81d2a1d2a4298a306c214e4d37b10920a511`
- ABI: arm64-v8a. Package: `com.propninja.crm`. versionCode 55, versionName 1.0.54
- API: `https://crm-production-e81d.up.railway.app`
- Cleartext: manifest `@xml/production_cleartext_disabled` resource `0x7f150004`
- List viewport on the 720×1600 emulator: 891px. Short display 720×1280: 571px. Font scale 1.3: 847px
- Idle: 36 samples, 35 at y=674, one 36px shift, no reversal
- Calling Data tests 19, mobile Jest 60 suites / 365 tests, `tsc --noEmit` clean, stability gate passed

1.0.53 remains the previous employee APK. This release does not replace that file.

## Release freeze — 18 Dec 2026

Android 1.0.53 / versionCode 54 was the previous employee release.

- APK: `C:\Users\Admin\Desktop\PropNinja-CRM-2.0-v1.0.53.apk`
- Size: 35,417,956 bytes
- SHA-256: `716DEF6F334141761E0988BF4710180957CE34AF4A02642B17171307556C64A7`
- Certificate SHA-256: `3f3f3e61d6b19662461ff7a34dbd81d2a1d2a4298a306c214e4d37b10920a511`
- ABI: arm64-v8a. Package: `com.propninja.crm`
- API: `https://crm-production-e81d.up.railway.app`
- Cleartext: `xml/production_cleartext_disabled`
- 1.0.52 remains `C:\Users\Admin\Desktop\PropNinja-CRM-2.0-v1.0.52.apk`, 35,413,404 bytes, SHA-256 `6660615A7A5742AE532E2A0EF6C6451F3A73F5F8A2DA6A43824ED8517FF4DCFB`

Physical handset and SIM acceptance are pending. If Data Centre scrolls on a phone, collect Profile → Share diagnostic report before changing the list. Do not build 1.0.54, deploy Railway, deploy Vercel, or change production data from this freeze.

Mobile `tsc --noEmit` is clean after the screen-stability test stopped using `never`. Jest is 60 suites / 364 tests and still requires `--forceExit` (KI-18). The complete Playwright suite on the isolated database passed 46 tests (Chromium and mobile).

The notes below are the earlier acceptance log. They are not the current release pointer.

Resume point: Playwright against the isolated API, then the 1.0.52 APK if that run finishes.
Do not rewind. The 1.0.52 commit was `e1b8167bafa7f7a31733ff80351d21520f1cdaaa`. 1.0.53 is `aa61848` plus the test-only commit after it.
Do not repeat the items marked done below. Do not start a second Gradle assemble while one is running.

## Done

1. API regression. Fresh databases on 127.0.0.1:5434, names ending `_test`. No API application source changed (`git diff 9bb3d4e HEAD -- apps/api` is test files only). Evidence: `terminals/816316.txt` (original 21), `terminals/813388.txt` (188 files passed, 8 skipped; 1055 tests passed, 68 skipped), `terminals/813378.txt` (allocation 13), `terminals/813379.txt` (individual target 12), `terminals/813377.txt` (outcome status 2). Combined after the three dedicated files: 191 passed files, 8 skipped files, 1082 passed tests, 68 skipped tests.
2. Lead create, status, and notes. Screenshots `C:\Users\Admin\Desktop\propninja-1.0.49-native\110-lead-create.png`, `111-lead-status.png`, `112-lead-saved.png`. Synthetic lead PROP-0002, id `f7e4cf79-acd3-4d55-a817-ecd70d930dbb`, status negotiation, notes saved.
3. Remaining mobile screens. Screenshots 113–135 in the same folder: My Lead Details, My Leads search, follow-up, site visit create/reschedule/complete, dial-pad call and return, project detail, unit A-101, bookings list, WhatsApp sheet (not sent), WhatsApp Blaster, Force Update gate. Visit id `9d11e62e-941e-4a9f-bfa8-555a44e36f38` completed. Booking creation on mobile is not implemented; the seeded booking was opened.
4. Offline. HTTP proxy on 3001 in front of the isolated API on 3002. Screenshot `135-offline-disqualify.png`. Refused save, hang, dropped response, one replay rejected, token refresh 401 after session revoke. No duplicate lead or call record in the count notes from that run.
5. Calling report. The extra operational row is the incoming `agent_call_logs` row at 2026-12-16T14:23:49.374Z, 8 seconds, allocated Data Centre match. Two superseded dialler sessions had no evidence. Formula was not changed.
6. Scroll and memory. The 30px Data Centre move matches the network banner, not a list jump. Short PSS samples at 720x1600 stayed in the 181–186 MB band and dropped after leaving Call. The three 401s were an expired access token; heartbeat skipped refresh. Client fix is in `apps/mobile/src/lib/apiClient.ts`.
7. Suites already green on this commit: mobile Jest 60 suites / 362 tests (`terminals/813393.txt`), stability 13 suites / 110 tests (`terminals/813396.txt`), web Vitest 32 files / 105 tests (`terminals/813394.txt`), API tsc exit 0 (`terminals/813398.txt`).

## Not done

- Playwright. First attempt died on the Windows standalone symlink (`terminals/923746.txt`). Retry passed 2 login tests and was aborted (`terminals/923748.txt`). Not a pass.
- Mobile tsc is red on an unchanged test. `git diff 9bb3d4e HEAD` does not include `apps/mobile/src/screens/__tests__/screenStabilityMatrix.test.tsx`. `terminals/813397.txt`: TS2786 and TS2698 at line 451, `<Screen {...(props as never)} />`. Jest still passed that file. Do not call the package typecheck green.
- APK 1.0.52 was not produced. Assemble was aborted during Gradle (`terminals/923747.txt`). `C:\Users\Admin\Desktop\PropNinja-CRM-2.0-v1.0.52.apk` does not exist. Do not overwrite 1.0.48–1.0.51.
- Emulator-5554 is not running on this resume. Do not rebuild it for items already screenshotted.
- Physical handset and SIM were never attached.

## Next command

Playwright is not passed. `terminals/451244.txt`: 42 passed, 4 failed. Repeat of the two lead tests: `terminals/451248.txt`, 4 failed. APK assembled and verified: `C:\Users\Admin\Desktop\PropNinja-CRM-2.0-v1.0.52.apk`, 35,413,404 bytes, SHA-256 6660615A7A5742AE532E2A0EF6C6451F3A73F5F8A2DA6A43824ED8517FF4DCFB, versionName 1.0.52, versionCode 53, arm64-v8a, cert 3f3f3e61d6b19662461ff7a34dbd81d2a1d2a4298a306c214e4d37b10920a511. No 10.0.2.2 or 127.0.0.1. Manifest uses `xml/production_cleartext_disabled`. Git `e1b8167` equals origin/main. This is not full acceptance.

## Edited files already on origin/main

Commit `e1b8167`: API test fixtures, `apps/mobile/src/lib/apiClient.ts`, `apps/mobile/src/lib/__tests__/apiClient.test.ts`, `apps/mobile/app.config.ts` (1.0.52 / versionCode 53). Local `apps/mobile/android/app/build.gradle` is gitignored and also set to 1.0.52 / 53. No Railway deploy (API application source unchanged). No Vercel deploy (web source unchanged).

## Data Centre oscillation (1.0.53) — release candidate, handset unverified

Idle on emulator-5554, 10 real minutes, mid-list: start y 1391, end y 1391, max delta 0, spontaneous moves 0. That window was the layout build (header outside the list, banner overlaid). Outcome cycles after the retained-card change: 42 consecutive disqualifies, overlapping card delta 0, no lost ids. Three further saves also stayed at delta 0. The script then stopped because the Confirmed badge was off screen, not because a card moved. The emulator dialer does not write a matching call log, so Call Now correctly does not count. Keyboard close kept the same card y. Font scale 1.3 and 1080x2400 were each stable across two samples; changing the setting reflowed once. Display restored to 720x1600, density 320, font 1.0. FlatList was not replaced.

Committed and fast-forwarded as `aa61848` on origin/main. APK `C:\Users\Admin\Desktop\PropNinja-CRM-2.0-v1.0.53.apk`, 35,417,956 bytes, SHA-256 716DEF6F334141761E0988BF4710180957CE34AF4A02642B17171307556C64A7, versionName 1.0.53, versionCode 54, arm64-v8a, cert 3f3f3e61d6b19662461ff7a34dbd81d2a1d2a4298a306c214e4d37b10920a511, production API, manifest resource `xml/production_cleartext_disabled`. No 10.0.2.2 or 127.0.0.1. 1.0.52 was not overwritten. No Railway. No Vercel. Manufacturer phones and a physical SIM were not tested. This emulator does not represent every manufacturer.

## Data Centre oscillation (1.0.53) — earlier note, superseded

Root cause, from the current Calling Data screen, not from the old scrollTo comments:

1. Content-size mechanism. `ListHeaderComponent` held the live stats, the search field, wrapping chips, and the message line inside the only FlatList. Android `adjustResize` plus that header field scrolls the list to keep the field on screen whenever the header or a recycled row changes height.
2. Viewport mechanism. `QueryErrorBanner` was a flex sibling above every screen, so each show/hide (the measured 30px move, and a repeating failure) changed the list viewport in the opposite direction. List padding also followed `insets.bottom`.

Those two corrections chase each other. That is the continuous up/down motion. Absence of `scrollToOffset` was not the fix.

Code now: header and search sit outside the FlatList; stats lines are single-line; list padding is constant; the refresh banner is an absolute overlay; a confirmed removal keeps the card with call actions disabled until pull-to-refresh, scroll settled at the top, or leaving the screen. Diagnostic events `list-layout` and `list-offset-spontaneous` go through `propninja_stability_trace` (sizes and opaque ids only). Jest: CallingDataScreen 18 passed, stabilityDiagnostics passed, screenStabilityMatrix passed, `check-rendering-stability.mjs` passed. FlatList was not replaced.

Do not build 1.0.53 until the emulator idle window shows zero spontaneous offset moves. Emulator-5554 was not attached when this was written. AVD name: `PropNinja_QA`. Next command: start that AVD on port 5554, install a debug build aimed at the isolated API (`10.0.2.2`, not the production employee APK), park Data Centre mid-list, and record offsets for 10 minutes.

Files edited, not committed: `apps/mobile/src/screens/CallingDataScreen.tsx`, `apps/mobile/src/screens/__tests__/CallingDataScreen.test.tsx`, `apps/mobile/src/lib/callingQueueList.ts`, `apps/mobile/src/lib/stabilityTrace.ts`, `apps/mobile/src/lib/__tests__/stabilityDiagnostics.test.ts`, `apps/mobile/src/providers/network-provider.tsx`, `apps/mobile/scripts/check-rendering-stability.mjs`, `.cursor/rules/11-mobile-rendering-stability.mdc`. Version is still 1.0.52 / versionCode 53. Do not overwrite `C:\Users\Admin\Desktop\PropNinja-CRM-2.0-v1.0.52.apk`.
