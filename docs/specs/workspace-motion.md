# Workspace motion

## Goal

Make route changes, loading states and feedback consistent across the Alloca workspace.

## In scope

- Shared motion tokens and system reduced-motion preferences.
- Route exit and entry, shared sidebar indicator, and trigger-anchored popovers.
- Schedule, calendar and analytics loading placeholders, staggered card entry, metrics and chart reveals.
- Clear hover, keyboard focus, press and disabled states on workspace controls.

## Out of scope

- API changes, navigation changes and new gestures with no functional purpose.
- Animation of layout dimensions or positional offsets.

## Acceptance criteria

- Keep one route view present at a time and keep page controls usable during transitions.
- Use transforms, opacity, filter and SVG path length only. Individual transitions stay within 500 ms and their full sequence stays within 1.5 s.
- Loading reserves the layout of the final data. Metrics and charts animate only after their cards enter.
- Reduced motion retains a brief fade and shows metric and chart values without count-up or drawing.
