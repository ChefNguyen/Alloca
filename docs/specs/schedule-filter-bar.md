# Schedule filter bar

## Goal

Let users apply the resource filters together and return to the default Schedule view in one action.

## In scope

- Arrange location, name, resource type, category, date and capacity ahead of Search and Clear filters.
- Populate Category with the existing department directory and apply its value using the resource API’s `departmentId` filter.
- Reset Search and Clear filters to the first results page. Clear filters restores today, Room and unrestricted values for the other fields.

## Out of scope

- A new category model, database migration or API change.
- Changes to booking, availability calculations or the clickable time grid.

## Acceptance criteria

- Search is immediately before Clear filters, and Enter in the form applies the current valid filter values.
- Category filtering applies before pagination. An unavailable category directory leaves the other controls usable.
- Clearing immediately restores the initial filter values and the first results page. The date navigation controls continue to work.
