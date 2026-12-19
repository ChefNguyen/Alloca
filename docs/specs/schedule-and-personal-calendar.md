# Schedule and personal calendar

## Goal

Let users choose a room and free time from the landing page and see their own reservations in a calendar.

## In scope

- Shared navigation and workspace styling for signed-in users.
- Role-aware page search with keyboard navigation, and a Messages panel that explains the availability of direct messaging.
- A daily resource timeline with date, name, zone, type and capacity filters.
- The existing reservation form opened with the selected resource and half-hour slot.
- A personal month calendar and a selected-day agenda, with a link to booking history and management.

## Out of scope

- Changes to API contracts, booking authorization or booking state transitions.
- Shared calendars, invitations and recurring bookings.
- Direct messaging transport, conversations and unread counts.

## Acceptance criteria

- Signing in lands on Schedule. All signed-in users can reach My calendar and My bookings.
- A slot is selectable only when the resource availability API lists it as free. Failed requests are distinguishable from unavailable times.
- Creating a reservation refreshes the displayed schedule and calendar. Booking state and permissions follow the existing API.
- My calendar only displays reservations whose owner is the signed-in user, including bookings made for them.
- Timeline columns scroll independently on narrow screens. Calendar navigation and slot selection work with a keyboard.
- Page search lists the same destinations as the main menu and supports arrow keys, Enter, Escape, and Ctrl/Cmd+K.
- Schedule distinguishes free slots, unavailable slots, closed hours and suspended resources through labels as well as color.
