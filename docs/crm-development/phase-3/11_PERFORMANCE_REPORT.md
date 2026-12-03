# Performance

No list query was changed. The duplicate path adds one `getLeadById` only after a 409, and only when an existing id is known.

Volumes of 1,000, 10,000, and 100,000 leads were not loaded. There is no disposable database measurement in this run. No index migration is proposed.
