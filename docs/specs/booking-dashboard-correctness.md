# Booking overview and live dashboard

## Goal
Show accurate totals and availability across pages and authorized scopes, including during API failures.

## In scope
- Group the authorized bookings by status with the same owner and overlap filters as the table. Exclude the table status, sort and pagination.
- Return one current state per non-deleted resource using server time in Asia/Ho_Chi_Minh. Reveal no booking or owner details.
- Refresh visible dashboards every 30 seconds, on visibility return, after booking and on retry. Distinguish loading, empty, unavailable and successful responses.
- Support keyboard navigation and focus restoration in the two My Bookings dialogs.
- CI exercises both routing implementations and a live loopback HTTP server with disposable PostgreSQL. An optional local benchmark repeats successful reads for five isolated users for one minute and reports request latency.

## Out of scope
New reservation workflows, guest invitations, push delivery and production infrastructure changes.

## Acceptance criteria
- Eleven matching bookings across two pages count as eleven. Filtering a status preserves other totals. Scope and date changes invalidate counts.
- Only operational resources within an opening window and without ongoing confirmed bookings are free. Intervals include the start and exclude the end. The directory and summary agree.
- A failed request cannot become a zero or empty result. Retrying recovers without a page reload. Background refresh ignores stale responses.
- Tab stays within the dialog. Escape restores the opener unless a cancellation is being submitted.
- The live run verifies service health before and after exercise and fails on unexpected HTTP responses. No external hosts or persistent databases are involved.

## Verification
Run `pwsh -File scripts/test-booking-live.ps1 -Benchmark` after building the backend jar. The script requires Docker, Java 17 and Node 24. It checks authenticated application health, creates disposable local data and exercises concurrent booking. The optional benchmark measures three reads per client every half second after the last batch completes. Compare p50, p95 and maximum latency on the same machine and fixture. These numbers describe the local fixture only.
