# Analytics layout calibration

The measurements below record the earlier desktop calibration. The current workspace uses shared shell and spacing tokens (`--ws-edge`, `--ws-rail-gap`, `--ws-section-gap` and `--ws-card-padding`) so Analytics aligns with the other routes. The historical measurements are retained for reference.

## Goal

Calibrate the Alloca Analytics shell and typography against browser measurements at 1440 and 1920 CSS pixels.

## In scope

- Measure the public reference preview in Chrome at a fixed 1080 CSS pixel height.
- Use shared root tokens for the Analytics shell, rail, header spacing and report cards.
- Verify the same dimensions and text styles in the Alloca route with an isolated API fixture.

## Out of scope

- Copying the reference artwork, charts, branding or product content.
- Changing reports, role scope, exports or API contracts.

## Acceptance criteria

- Compare corresponding geometry and typography using computed styles and DOM rectangles with a 1 CSS pixel tolerance.
- Keep Alloca report controls, alerts and navigation functional with narrow-screen wrapping.

## Measured tokens

The measurements use `getComputedStyle()` and `getBoundingClientRect()` in Chrome DevTools MCP. The reference was the Analytics tab inside the public Dashboard v62 preview iframe with the iframe itself sized to 1440 or 1920 CSS pixels. Both pages used a 1080 CSS pixel viewport height and DPR 1. Alloca ran on the local Analytics route with intercepted read-only API fixtures.

| Token or distance | Reference 1440 | Alloca 1440 | Reference 1920 | Alloca 1920 |
| --- | ---: | ---: | ---: | ---: |
| Shell width | 1336.31 | 1336.31 | 1760 | 1760 |
| `--an-shell-padding` (T/R/B/L) | 34.56 / 37.44 / 37.44 / 23.04 | 34.56 / 37.44 / 37.44 / 23.04 | 36 / 42 / 40 / 26 | 36 / 42 / 40 / 26 |
| `--an-shell-radius` | 44 | 44 | 44 | 44 |
| `--an-shell-gap` | 34.56 | 34.56 | 40 | 40 |
| `--an-rail-width` | 79.23 | 79.23 | 79.23 | 79.23 |
| Visible sidebar width | 75.23 | 75.23 | 75.23 | 75.23 |
| `--an-rail-padding` / `--an-rail-gap-item` / `--an-rail-radius` | 9 / 8.1 / 999 | 9 / 8.1 / 999 | 9 / 8.1 / 999 | 9 / 8.1 / 999 |
| Visible sidebar to content | 36.55 | 36.55 | 42 | 42 |
| `--an-header-to-content` (header to toolbar) | 37.44 | 37.44 | 38 | 38 |
| Header to first KPI row | 99.44 | 99.44 | 100 | 100 |
| `--an-gap-section` | 18 | 18 | 18 | 18 |
| `--an-pad-kpi` (block/inline) | 22 / 24 | 22 / 24 | 22 / 24 | 22 / 24 |
| `--an-kpi-height` | 136 | 136 | 136 | 136 |
| `--an-pad-card` (block/inline) | 26 / 28 | 26 / 28 | 26 / 28 | 26 / 28 |
| `--ws-radius-card` | 30 | 30 | 30 | 30 |

Lengths are in CSS pixels. Typography below lists `font-size` / `font-weight` / `line-height` / `letter-spacing`. The reference and Alloca share each listed value at the given width.

| Element | 1440 | 1920 |
| --- | --- | --- |
| Page heading | 36 / 600 / 41.4 / −0.9 | 38 / 600 / 43.7 / −0.9 |
| Subtitle | 18 / 400 / normal / normal | 19 / 400 / normal / normal |
| KPI label | 14 / 600 / normal / normal | 14 / 600 / normal / normal |
| KPI value | 30 / 700 / 33 / −0.8 | 30 / 700 / 33 / −0.8 |
| KPI note | 13 / 400 / normal / normal | 13 / 400 / normal / normal |
| Chart title | 18 / 600 / normal / −0.3 | 18 / 600 / normal / −0.3 |

The chart and full-page heights depend on each product’s charts, report sections and data. The comparison covers the shared layout and typography measurements above.
