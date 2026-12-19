# Reservation form and attendee draft

## Goal

Make the reservation requester and time fields easier to scan and let users prepare an attendee list in the form.

## In scope

- Round all four corners of the Schedule timeline scroll container.
- Show the signed-in requester and retain the separate, role-gated booking owner picker.
- Rearrange the existing form around resource, date, time, title and attendees. Add and remove email addresses in the current form.

## Out of scope

- Gmail API configuration, delivery, contact lookup and storage of attendee emails.
- Recurrence, catering and changes to the reservation API or booking rules.

## Acceptance criteria

- The Schedule frame uses an even border while both scroll axes and sticky table headers remain available.
- The form displays the requester. Its existing role checks, validation and confirmed payload continue to work.
- Valid email addresses can be added and removed. Invalid and duplicate addresses show inline feedback.
- The form explains that attendees are a draft and invitations are not sent in this version.
