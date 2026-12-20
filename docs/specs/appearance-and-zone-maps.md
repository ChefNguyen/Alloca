# Workspace appearance and zone maps

## Goal

Offer a persistent workspace theme and make floor-map management easier to use.

## In scope

- Offer Light, Dark and System in Profile. Apply the choice before the first paint and follow operating system changes in System mode.
- Theme the document, workspace, forms, overlays and charts using the existing Alloca palette.
- Show each zone's location, map preview and available actions. Load all resources in the selected zone for position editing and report upload failures.

## Out of scope

- Server-side theme preferences, map storage or API contract changes.
- Changes to map permissions or replacing existing map assets.

## Acceptance criteria

- A theme change applies immediately, survives a reload and affects portaled dialogs. Native controls follow the effective theme.
- Zones distinguish an empty map from a loaded map. Only zones with maps offer position editing.
- Position editing includes resources beyond the first API page. Upload accepts PNG and JPEG up to 10 MiB and preserves server validation.
