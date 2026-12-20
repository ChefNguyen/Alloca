# Schedule reservation details

## Goal

Make Schedule the primary way to book a space and show useful room context around confirmed reservations.

## In scope

- Remove Floor map and Overview from the main menu and workspace jump search. The former Floor map entry redirects to Schedule.
- Open the existing reservation form from the full area of a free slot, prefilled with the resource, date, start and end.
- Distinguish confirmed reservations from other unavailable slots using confirmed time ranges from the availability API.
- Show room type, location, capacity, description, reservation time and an optional 2D preview on booked cells. Provide a map action in Bookings when a map exists.
- Show the booker's name and email on a booked cell only when the caller may already read that booking (admin: all; manager: own and same-department owners; employee: own). Other booked cells say "Another user".

## Out of scope

- Exposing booker identities beyond the existing booking read scope, or booking purposes, in shared availability.
- Changing authorization, operating hours, the booking horizon or booking confirmation rules.
- Adding floor map assets or modifying the admin map editor.

## Acceptance criteria

- A free slot opens the form with the exact selected interval. Booked, expired, suspended and closed slots cannot open a reservation from the grid.
- Hover, keyboard focus and activation can show booked resource details. Ordinary unavailable slots have no booking metadata or map preview.
- The availability contract returns reserved time ranges using the existing visibility and day boundaries and keeps the existing free-slot response.
- For a reserved slot in a zone with an uploaded floor map, show a focusable map action beside the reservation marker. Open the 2D map popover with the resource name and configured position when available.
- A slot in a zone without a map only shows the reservation marker.

