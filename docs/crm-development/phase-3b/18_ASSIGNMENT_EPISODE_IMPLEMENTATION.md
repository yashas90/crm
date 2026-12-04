# Assignment episode implementation

`leads.assignment_episode_id` is maintained inside the lead transaction.

`assignLead`, calling-data reassignment, and an ownership change allocate a new UUID. `assignLead` does this even when the user id is unchanged. `assignWithHistory: false` still skips `lead_assignments` and the assignment activity. Releasing a lead sets the UUID null. A patch that does not change the owner keeps the UUID and initializes it when an assigned lead still has null.

Round-robin cursor advancement for new leads runs inside `createLead` after the duplicate-phone check, through `allocateAssigneeInTransaction`, with the assignment rule row locked. Portal creation uses that path. Meta assignment uses the same allocator inside the assignment transaction.

Not separately retested in this batch: user deletion, import reassignment, and NA-pool release against the live cluster.
