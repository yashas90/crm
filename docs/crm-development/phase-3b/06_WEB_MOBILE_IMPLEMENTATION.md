# Web and mobile implementation

## Web

The existing follow-up panel now shows the customer name, the current status, the existing next follow-up, and an eligible upcoming visit when the lead's visit list contains one. Save and complete stay disabled while the request is pending. The panel shows the API error, a saved state, and a disabled exception field that explains the reason cannot be stored. "Use upcoming visit" fills the next follow-up time from the visit start. It does not create a second form.

The edit form tells the user that qualifying a lead needs a future follow-up or an upcoming visit. The API remains the check.

The lead inbox adds a "Needs next action" control. Selecting it sets `review=missing-next-action` in the page URL. The API query sends `missingNextAction=true` and does not also send a stage status. Counts come from `needsFollowUpReview` on the existing stage-count response. The browser does not load every lead to compute that count.

Light and dark styles use the existing card, border, and text tokens. The new controls are buttons and inputs with visible focus rings.

## Mobile

`LeadDetailScreen` shows the same requirement above the existing follow-up controls. Save errors still surface through the existing alert, which includes the API message. There is no separate mobile decision function and no exception field, because a reason cannot be stored.

Native runtime and visual verification were not available. No emulator was installed or launched. The mobile API isolation tests still pass. This is not native evidence.

## Development API isolation

Web and mobile development stay on the isolated API configuration already used for this workspace. This phase did not point either client at a production host.
