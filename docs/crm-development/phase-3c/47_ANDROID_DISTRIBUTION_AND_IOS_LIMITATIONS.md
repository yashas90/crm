# Android distribution and iOS limitations

Reviewed 8 December 2026 from Google Play's "Use of SMS or Call Log permission groups" (`https://support.google.com/googleplay/android-developer/answer/10208820`) and from Android's dial and telecom references. Play says the article will be updated; the notes below are the page as fetched that day.

## Google Play

Call Log permissions are restricted. The permitted default-handler uses are default SMS, default Phone, and default Assistant. Those apps must be the default handler before prompting, and must stop using the permission when they are not.

There is an exception list that includes "Enterprise archive, business and enterprise customer relationship management (CRM), and/or enterprise device management" with corporate login. For CRM, the page marks `READ_CALL_LOG` and `PROCESS_OUTGOING_CALLS` as the permissions that may be requested, subject to review. `WRITE_CALL_LOG` is listed on the same row without that CRM mark. A CRM does not automatically qualify. The developer must submit the Permissions Declaration Form. Undeclared use can remove the app.

The same policy's spyware section forbids exfiltrating data that is not required for the declared feature. An unfiltered personal call log does not fit a CRM exception. Call recording is listed under invalid use cases for these permissions.

The Dial Intent is the documented alternative that does not need `CALL_PHONE`.

Private distribution, including a direct APK or Managed Google Play, does not remove Android's permission dialogs or the privacy duty. Sideloading can still grant `READ_CALL_LOG` on a device, and that grant is not Play approval. Managed Play is the distribution path to evaluate if the company wants call-log evidence and Play's CRM exception. Public Play with `READ_CALL_LOG` is a release blocker until a declaration is approved. Public Play without `READ_CALL_LOG`, using only `ACTION_DIAL` and manual disposition, is the path that does not depend on that exception.

## Release blockers for a store build that reads the call log

- Play declaration accepted, or a decision to ship without the permission.
- Prominent disclosure that matches the filtered upload, not the current "required to use the app" prompt.
- No unfiltered `agent_call_logs` upload in that build.
- Legal review of employee personal-device collection.

## iOS

`LSApplicationQueriesSchemes` already includes `tel`. `Linking.openURL("tel:...")` can open the Phone app. The user places the call. iOS does not give a third-party app the cellular call history, the duration, or the dialed SIM. CallKit observes the app's own VoIP calls. It is not a cellular call log. Background modes in the current plist are location, fetch, and processing. They do not reveal cellular call state.

iOS fallback: open the dialer, then ask for a manual disposition. That record stays Level 0. It does not resolve the escalation timer. Cloud telephony is not added to fill the gap.

Android and iOS will not show the same evidence badge. The product copy has to say so.
