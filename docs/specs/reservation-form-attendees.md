# Reservation guests, calendar invitations and verification

## Goal
Save guests with a room booking, invite each guest privately and send an update when cancelled. Verify the full workflow in Chromium and monitor public application reachability.

## In scope
- Preserve the requester and delegated owner picker. The owner uses one seat. Rooms accept up to the remaining capacity and at most 50 additional guest addresses. Validate format, duplicates and owner address on the server.
- Persist normalized addresses atomically with the booking. Return addresses only in authorized booking details. Include guests in idempotency matching, independent of order and case.
- With SMTP configured, queue one calendar request per guest. Send cancellation with the same UID and higher sequence for a previously sent request. Stop after five attempts or the start time. When disabled, store guests without sending or backfilling mail.
- Run browser tests with isolated PostgreSQL and captured SMTP, and a read-only scheduled HTTPS check of the public frontend and authenticated API boundary.

## Out of scope
RSVP tracking, contact lookup, recurring events, changing booking ownership, provisioning production mail accounts and payment for new cloud services.

## Acceptance criteria
- Reject malformed, repeated, over-capacity, owner and non-room guests. Existing requests with no guests keep working.
- Creation, replay, history and cancellation work with per-recipient ICS attachments. No guest addresses in list responses, logs or other guests' mail. Failed SMTP cannot roll back a reservation.
- Exercise desktop and mobile UI against disposable services. Public reachability checks fail on an incorrect status or body and never submit credentials.

## Deployment
Use the protected aws-demo environment. Pass SMTP settings only to the deployment step. Keep secret values out of Run Command history and job logs. Reject partial configuration and line breaks. Check authenticated STARTTLS on startup when mail is configured. Keep the previous container available for rollback. Report the Flyway schema version from the new container without printing application logs.
