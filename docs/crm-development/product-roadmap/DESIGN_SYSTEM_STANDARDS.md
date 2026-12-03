# Design System Standards

**Status:** REGISTERED — NOT APPLIED

Standards are introduced incrementally from Phase 3. A module batch must not restyle unrelated screens.

## Direction

- Desktop-first management surfaces and mobile-first field sales, on the existing Next.js and Expo apps.
- Reuse `packages/ui` and existing dashboard patterns before adding components.
- Roles stay `admin`, `manager`, and `agent`. New personas are views, not new database roles, until D-ROLE-01 is approved.

## Tokens and components to standardize when a design batch is approved

| Area | Expectation |
|------|-------------|
| Typography | One scale for headings, body, and table text |
| Spacing | Shared spacing steps; no one-off page margins as a system |
| Color | Status colors for lead status, visit state, and booking state mapped to existing enums |
| Forms | Shared field, label, error, and helper patterns |
| Tables | Shared density, empty state, and pagination |
| Buttons | Primary, secondary, and destructive with consistent labels |
| Dialogs | Confirm destructive actions; do not invent new modal systems per page |
| Status | Use `leadStatus` labels until D-LEAD-01 chooses otherwise |
| Loading / error | Skeleton or spinner plus an explicit error message with retry |
| Responsive | Management layouts usable on desktop; field tasks usable on phone |
| Accessibility | Labels on inputs, visible focus, not color-only status |

## Out of scope until a redesign batch

Global visual replacement of the 68 web pages or 32 mobile screens. Module work may touch only the screens that batch owns.
