# Web to mobile calling

A later workflow, not this phase. The web CRM Call Customer action creates a server call request for the signed-in executive. It does not dial. The phone app shows the customer and, after the executive confirms, runs the same personal-SIM `tel:` path as a call started on the phone.

## Reuse

The API already authenticates the mobile app. `expo-notifications` is installed. `app.config.ts` sets `enableBackgroundRemoteNotifications` to false, so a remote push channel is not an existing capability. A new push transport needs its own review. Until then, the phone loads pending requests when the executive opens the app or returns to the foreground.

Escalation notifications stay internal. This request is not an escalation notification and must not fan out to managers.

## Request rules

- Bound to organization, executive, lead, current assignment episode, and destination, same as a call session.
- Expires. A stale request cannot be confirmed.
- One active request per lead and executive. A repeat click refreshes expiry and does not create a second dial.
- The confirmation nonce is single-use. Replaying the confirm response does not open a second session.
- If several devices are registered, every device may display the request. The first confirm wins and the others show that it was taken.
- If the phone is offline, the request waits until expiry. The server does not dial.
- The app never starts a call from a push or a background fetch. The executive confirms on screen, then the system dialer opens.

No cloud number is inserted between the executive's SIM and the customer.
