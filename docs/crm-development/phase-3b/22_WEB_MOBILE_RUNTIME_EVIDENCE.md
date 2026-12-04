# Web and mobile runtime evidence

Web follow-up and lead edit forms can send `exceptionReason` and `exceptionDurationHours`. The follow-up panel loads `GET /api/leads/:id/follow-up-exceptions` and shows the current exception expiry. Mobile follow-up scheduling can send a reason with the 48-hour default.

Signed-in administrator, manager, and agent browser sessions were not run against this build. The isolated web process was not restarted. Native mobile runtime was not run. Screenshots were not captured.
