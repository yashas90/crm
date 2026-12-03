# Visual QA

Signed-in lead pages were not opened during closure. A disposable database could not be created, and the configured `propninja` database was not used for screenshots. There is no file under `docs/crm-development/phase-3/screenshots/`.

Checked in code:

- The error is an alert with the existing message.
- The link renders only when `existingLeadId` is a string.
- The submit button stays disabled while the mutation is pending.

Screenshots were not captured. Widths 1440, 1280, 1024, 768, and 390 were not rechecked on the live list. Those layouts were already present and were not restyled.

Light and dark themes were not switched for this change.
