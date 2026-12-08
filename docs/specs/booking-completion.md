# Booking completion job

## Goal

Complete elapsed bookings and record the system transition.

## In scope

Scan every minute and on startup. For each confirmed booking with end time at or before the current time, atomically update the booking and create a status history entry with a null actor. Retry safely after failure and serialize concurrent workers with resource and booking locks.

## Out of scope

Notifications, changes to cancellation rules, and public APIs.

## Acceptance criteria

- Elapsed confirmed bookings become completed with exactly one system history entry.
- Future, cancelled and already completed bookings remain unchanged.
- Concurrent or repeated scans do not duplicate transitions. Failed transactions can be retried.
