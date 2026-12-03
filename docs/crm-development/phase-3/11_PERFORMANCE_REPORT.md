# Performance

No list query was changed. The duplicate path adds one `getLeadById` only after a 409, and only when an existing id is known.

The closure attempt connected to local PostgreSQL and could not create `propninja_phase3a_test` (`permission denied to create database`). The configured database `propninja` was not loaded. No measurement exists for 1,000, 10,000, or 100,000 leads. No index migration is proposed.
