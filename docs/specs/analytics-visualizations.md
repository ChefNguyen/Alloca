# Analytics visualizations

## Goal

Make booking demand, booking status and resource utilization easy to compare in the same report.

## In scope

- Show a daily trend with separate active and cancelled series, a booking status breakdown, a stacked column chart by weekday and ranked resource utilization.
- Use each selected period and resource scope consistently with the current Analytics API. Keep the detailed table, alert actions and CSV export accessible.
- Offer 7-, 30-, and 90-day periods through yesterday so older bookings remain discoverable when recent days have no activity.
- Let users inspect chart data with the pointer, touch or keyboard within each chart.
- Apply shared Motion transitions to period and workspace tab selections, and reveal charts with the existing motion tokens and reduced-motion preference.

## Out of scope

- New API queries, fabricated comparison data or hourly heatmaps. The Analytics endpoint aggregates by date.
- Changes to permissions, utilization calculations or alert thresholds.

## Acceptance criteria

- Zeroes, empty results and ineligible utilization are distinguishable. Chart labels use the real data for the active filters.
- The selected period applies to both reports and the CSV export. An unavailable alerts request does not block the charts.
- Daily values and chart summaries are available as text. The layout fits narrow screens.
- The weekday chart shows Monday through Sunday on a shared count axis, with separate segments for confirmed and completed bookings. Each column shows its total, including zero, and excludes cancelled bookings.
- Trends shows counts for the nearest date and supports arrow-key navigation. Booking status shows the active count and label at the center, with percentages in the legend. Bookings by weekday shows the selected day's total and breakdown.
- Hover and keyboard focus preview details. Activation pins the item, and activating it again or pressing Escape clears the pin. Changing the report clears previous chart selections.
- The active chart element and its tooltip stay sharp while other data marks in the same chart recede. Axis labels and control text stay readable, and the idle appearance returns when the preview or pin clears.
- Trends uses a crosshair over the plot. Trend and weekday details follow the height of the active point or column and sit above it with a clear gap.
- Chart details list one series per row with right-aligned counts. A single panel moves between points. Only the selected donut slice moves. Smaller slices slide outward with a visible gap, while a slice covering more than half the ring grows around the ring center. The previous slice returns to its original position as soon as selection changes. Reduced motion disables the glide, lift and blur.
- The donut readout keeps its typography and row positions fixed between the total and any status. The text uses an opacity transition independent of the slice movement.
- Period and administration controls work with the keyboard. Reduced motion skips movement. Loading keeps the chart regions in place.
