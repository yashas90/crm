# Web and mobile compatibility

Web create stays `POST /api/leads`. The new `details.existingLeadId` is optional. Older clients that only read `error.message` still show "Lead with this phone already exists".

Mobile uses the same JSON. `LeadCreateScreen` opens the lead only when that id is present. Navigation name `LeadDetailScreen` is the existing stack route.

No second mobile API was added. Development API base URL behavior was not changed. The Expo app was not launched against a device or production.
