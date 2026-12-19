# Sidebar, account settings and help

## Goal

Keep the active workspace destination easy to identify and make account actions and help easy to reach from any signed-in page.

## In scope

- A fixed-width icon rail with a lift on inactive links, and Settings and Help center pinned at the bottom.
- A circular avatar that opens a keyboard-accessible account menu with the signed-in identity and account actions.
- Settings that open Administration for admins and personal settings for employees and managers. The personal settings page uses the existing profile and password actions and adds a browser-level reduced-motion preference.
- A Help center with searchable booking FAQs, contextual links and verified workspace shortcuts.

## Out of scope

- Changes to authorization, profile APIs, storage schema, or the workspace time zone.
- Support-message delivery, portfolio data, currency settings and theme customization.

## Acceptance criteria

- Only the active destination has a charcoal disk. Inactive destinations lift on hover and preserve visible keyboard focus. Reduced motion disables the lift.
- The rail has no width toggle. Settings and Help center remain reachable at short viewport heights. Avatar actions work with keyboard and pointer input.
- Role-based Settings destinations are consistent across the rail, avatar menu and workspace search. Administration stays admin-only.
- Personal settings keep validated profile/password actions. Reduced motion persists after a reload and respects the system preference.
- Help search filters the published answers and provides a clear empty result.
