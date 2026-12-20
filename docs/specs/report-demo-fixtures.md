# Demo fixtures for report screenshots

## Goal

Populate the Alloca development workspace with a realistic schedule, personal booking history, and analytics for the report screenshots.

## In scope

- Reuse the existing demo accounts and their Engineering, Marketing, and Sales departments.
- Add four location groups with rooms, desks, and equipment. Populate current and upcoming schedules and all three historical report periods with reservations, status history, and in-app notifications.
- Exercise employee self-booking, manager delegation, and admin access through the live API. Reconcile utilization, trends, and CSV against persisted bookings.

## Out of scope

- Deleting, renaming, or resetting existing records or accounts.
- Changes to app permissions, application behavior, external notifications, or deployment.

## Acceptance criteria

- The seed checks the expected demo account IDs and runs transactionally. Repeating it on the same date does not create duplicate fixtures.
- Completed and cancelled history stays visible in personal views. Schedule shows occupied and open times, and booking history and notifications agree with the reservation status.
- Admin sees all departments. A manager sees the owning department in analytics and can book for a teammate. An employee can manage their own bookings and receives an access denial from analytics.
- Actual bookings yield nonzero reports for 7, 30, and 90 days. The per-resource totals and CSV reconcile with the database.

## Verification

Apply [report-demo-seed.sql](../../backend/scripts/report-demo-seed.sql) in a single transaction after confirming the development database and its demo accounts. Use a rollback to preview the inserted status counts.

With the frontend and backend running locally, run `node frontend/tests/report-demo-live-smoke.ts` from the repository root. The test uses the documented development accounts and cancels the reservations it creates. The cancelled rows remain visible in booking history.
