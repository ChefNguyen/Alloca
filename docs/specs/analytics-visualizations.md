# Analytics visualizations

## Goal

Make booking demand, booking status and resource utilization easy to compare in the same report.

## In scope

- Show a daily trend with separate active and cancelled series, a booking status breakdown, a weekday profile and ranked resource utilization.
- Use each selected period and resource scope consistently with the current Analytics API. Keep the detailed table, alert actions and CSV export accessible.
- Offer 7-, 30-, and 90-day periods through yesterday so older bookings remain discoverable when recent days have no activity.
- Apply shared Motion transitions to period and workspace tab selections, and reveal charts with the existing motion tokens and reduced-motion preference.

## Out of scope

- New API queries, fabricated comparison data or hourly heatmaps. The Analytics endpoint aggregates by date.
- Changes to permissions, utilization calculations or alert thresholds.

## Acceptance criteria

- Zeroes, empty results and ineligible utilization are distinguishable. Chart labels use the real data for the active filters.
- The selected period applies to both reports and the CSV export. An unavailable alerts request does not block the charts.
- Daily values and chart summaries are available as text. The layout fits narrow screens.
- Period and administration controls work with the keyboard. Reduced motion skips movement. Loading keeps the chart regions in place.
