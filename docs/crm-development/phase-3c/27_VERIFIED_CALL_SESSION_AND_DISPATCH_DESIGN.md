# Verified call session and dispatch

A session is authorization and episode binding. A verified contact row is a later, separate fact. Creating a session does not create evidence.

## Session

The server allocates the id. The row stores organization, lead, actor, `assignment_episode_id`, the lead phone, and `users.phone` as copied under the lead lock. `created_at` and `expires_at` come from `clock_timestamp()` after that lock. The provider name and `Call.Sid` are null until a dispatch result is stored. The customer-leg id is null until an authenticated read returns one.

`dispatch_state` is one of `authorized`, `dispatching`, `accepted`, `unknown`, `superseded`, `expired`, `technical_failure`, `evidence_bound`.

`authorized` means committed and not yet sent. `dispatching` means one worker claimed it before `expires_at` while the lead episode and owner still matched. `accepted` means the provider returned `Call.Sid`. That is still not a customer attempt. `unknown` means the HTTP result was lost or timed out. `superseded` means the episode or owner changed before the claim. `expired` means `expires_at` passed in `authorized`. `technical_failure` means the provider or the local validation proved no customer leg (HTTP 400, 401, 409, 429, 500, or a later read with leg 2 `failed` or `null`). `evidence_bound` means one verified-contact row points at this session.

## Dispatch rules

The provider call runs outside any database transaction. The claim transaction sets `dispatching` only from `authorized`, only before expiry, and only when the locked lead still has the same episode and owner. A second claim updates zero rows.

There is no documented Exotel idempotency key. A timeout or a lost body becomes `unknown`. The worker must not call connect again. A unique `From`, `To`, and `DateCreated` hit is not session identity, including when two calls share those numbers. Automatic attachment is withdrawn. See `38_PROVIDER_DISPATCH_CORRELATION_AND_RECOVERY.md`. An authorized recovery may attach a `Sid` only when an authenticated read shows a correlation value that was stored on that one session before the call. Nobody dials again as part of recovery.

If the callback arrives before `Call.Sid` is stored, the inbox keeps it, keyed by the provider `CallSid`. It does not resolve a timer. Binding happens when the connect response, or the recovery rule above, stores the same `Sid` on the session, and a subsequent authenticated read matches From, To, and account.

A callback after expiry or after reassignment still belongs to the session that holds that `Sid`. Expiry blocks a new dial. It does not discard evidence for a dial that already received a `Sid`.

## Provider-independent adapter

The adapter does not assign leads, escalate, or calculate incentives. Proposed interfaces, documentation only:

```ts
type NormalizedLegStatus =
  | "completed"
  | "no_answer"
  | "busy"
  | "failed"
  | "not_attempted"
  | "canceled"
  | "unknown";

interface VerifiedTelephonyPort {
  initiate(input: {
    sessionId: string;
    agentE164: string;
    customerE164: string;
    callerId: string;
  }): Promise<
    | { kind: "accepted"; providerCallId: string }
    | { kind: "rejected"; providerErrorClass: "validation" | "auth" | "busy_agent" | "rate_limit" | "provider" }
    | { kind: "unknown" }
  >;
  retrieve(providerCallId: string): Promise<{
    accountId: string;
    from: string;
    to: string;
    leg1: NormalizedLegStatus;
    leg2: NormalizedLegStatus;
    customerAnsweredBy: "human" | "machine" | "not_sure" | "absent";
    customField: string | null;
  }>;
}
```

`unknown` from `initiate` is mandatory when the result cannot be classified. The contact domain, not the adapter, decides eligibility. No source file is added in this phase.

An inbox table is required. The callback and the authenticated read are different events, and the callback may arrive first or twice.
