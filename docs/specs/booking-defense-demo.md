# Booking demonstration

## Goal

Show the difference between competing room reservations and retries of the same request.

## In scope

Use two dedicated Alloca demo employees, a free half-hour at Lotus B on a future date, and the published booking API. Print response codes, replay evidence, and final history. Use Node 24 without adding dependencies.

## Out of scope

Load testing, editing existing reservations, direct database access, credential generation and email delivery.

## Acceptance criteria

- No arguments runs a self-contained rehearsal without network access. Only an explicit live run can create reservations.
- Send two independent requests, expect one 201 and one 409, then replay the successful request and reject changed input with 422.
- Cancel only bookings created by this run, including on failed assertions. Replay cancellation and verify one confirmation and one cancellation.
- Never print credentials or tokens. Leave an identifiable title for manual recovery if the network is unavailable.
