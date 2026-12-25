# Finding the next bookable day

## Goal

Help a user who opens Schedule after closing time find a free half-hour slot.

## In scope

Show a notice when the resources on the current page have no slots. Search later dates on demand, using the existing availability API and the Vietnam booking window. Keep the applied filters and page.

## Out of scope

Changing operating hours, holding a slot, searching other pages, changing permissions or booking automatically.

## Acceptance criteria

- Show a specific explanation after closing. Distinguish a fully booked or closed date from missing or failed data.
- Skip suspended resources and dates without openings. Never search beyond day 30. Limit each user-initiated search to seven days, with an option to continue.
- Open the first matching date and refresh the grid. A failed lookup can be retried without skipping the failed date.
- Ignore stale results after navigation or filter changes. Do not issue speculative requests on page load.
