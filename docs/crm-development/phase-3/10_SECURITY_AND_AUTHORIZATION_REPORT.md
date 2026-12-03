# Security and authorization

List, count, export, and note routes were not widened. They still resolve assignment scope before querying.

Duplicate 409:

- Message stays "Lead with this phone already exists".
- Owner name, phone, and email are not added.
- `details.existingLeadId` is set only when `getLeadById` returns a row and `canViewLead` is true.
- A caller who cannot view the lead gets the message without an id.

The unit test covers both shapes. A live cross-team HTTP test was not run because it needs a database.

No new customer message is sent. Logger redaction was not weakened.
