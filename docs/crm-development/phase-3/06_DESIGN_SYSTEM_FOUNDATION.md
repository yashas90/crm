# Design system foundation

No global theme change was applied. The lead screens keep the current `packages/ui` tokens, buttons, inputs, tables, and status chips.

Official brand colors remain in `packages/brand/src/colors.ts`. Web component primary and mobile indigo are still the live themes. Replacing them across the app needs a separate design approval.

Lead-only changes use existing `Button`, `Input`, `Label`, and a text link. Focus and error color come from the current destructive and underline styles.
