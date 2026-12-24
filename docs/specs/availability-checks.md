# Browser regression and public availability checks

## Goal
Catch broken reservations and detect an unreachable deployed frontend or API.

## In scope
Exercise Chromium against the production build and a loopback-only fixture with PostgreSQL and Mailpit. Check the public SPA and the standard unauthenticated API response on a schedule using GitHub Actions.

## Out of scope
Real email delivery, authenticated production access, uptime guarantees and infrastructure provisioning.

## Acceptance criteria
- A browser can sign in, add a room guest, confirm, read the guest back and cancel. Both calendar messages share a UID. Check dialog focus, analytics interactions and dashboard retry.
- A scheduled probe checks the SPA and API independently. Fail after bounded retries on network failures, timeouts, unexpected status or content. No secrets or production data changes are required.
