---
name: living-world-map-builder
description: Build, extend, diagnose, and deploy living-world spatial intelligence maps with 3D terrain/buildings, live geospatial feeds, temporal playback, simulations, and data provenance. Use for digital-twin maps, city-scale visualizations, and map-first real-time operational intelligence apps, including the Spatial Intelligence Boston project.
---

# Living-world spatial intelligence map builder

Use this skill when asked to build a new map application or adapt an existing spatial intelligence/digital twin app. Distinguish *a rendered map demo*, *a working map app*, and *a live deployment*. Never describe a mock feed as live telemetry.

## SI Boston and Living Atlas

Read [the source guide](references/boston-lineage.md) first for this project. Use the living-world MCP tools when available. Start with list_cities and inspect_city, then use search_sources for provenance, project_point for scene placement and audit_atlas for export diagnostics. Keep the existing Three.js engine and city-specific adapters. Reserve the MapLibre scaffold for a new sample app. Treat the general design guidance below as recommendations and verify current behavior in source.

## Source-of-truth rules

1. For a repo or local path, inspect accessible project files and README/package manifests first. If the path is unavailable, inspect an accessible linked repository or provided archive; otherwise treat the patterns below as a new template, not a verified implementation.
2. Ask for missing inputs only if they block progress; otherwise choose a working city-centered starter (Boston default only when user mentions Boston). State synthetic/example data explicitly.
3. Reuse proven project patterns and test cases; do not assume inaccessible source files were read. Read `references/boston-lineage.md` for provenance and `references/architecture.md` for design.
4. Prefer a thin, modular architecture; keep viewport/map renderer distinct from ingestion, normalization, analytics, playback, storage, and UI. Keep secrets server-side.

## Build workflow

1. **Inventory**: Determine the geographic boundary, primary use case, basemap/3D renderer, data providers, license, latency goal, temporal requirements, persistence, hosting, supported devices, and existing source structure. Write a concise input matrix with verified vs assumed entries.
2. **Data contracts**: Declare stable feature IDs, WGS84 GeoJSON coordinates, source timestamps, ingestion timestamps, validity/TTL, CRS conversion, quality flags, and clear semantic layer definitions. See `references/data-contracts.md`.
3. **Living world core**: Create map viewport; add terrain/elevation and 3D buildings where legally and technically available; add typed, toggleable geospatial layers and selectable features; provide an at-a-glance status panel, search, legend, and freshness indicators. Use accessible controls and touch-safe pointer event handling.
4. **Live pipeline**: Connect approved feeds through adapters with authentication, rate limiting, backoff, deduplication, health metrics, and source attribution. Make disconnected/stale feeds visible. Historical snapshots, not only current state, are required for replay.
5. **Time axis**: Implement live, pause, scrub, speed, and selected time window. For consistent cross-feed playback, separate event time from arrival time; normalize in UTC; preserve source provenance. Do not interpolate events unless the underlying quantity supports interpolation.
6. **Spatial intelligence**: Add optional geofences, proximity, spatiotemporal joins, alerts, forecasts, scenario overlays, and utility topology; label forecasts and synthetic scenarios separately from observed data.
7. **Performance**: Choose viewport-based fetching, clustering/tiling, level of detail, indexed time queries, progressive asset loading, worker offloading, and frame budgets. Quantify mobile performance separately. Never ship massive uncompressed assets by default.
8. **Verification**: Run tests for map loading, temporal accuracy, CRS, feed staleness, repeated event IDs, data attribution, touch gestures, reconnection, offline/error conditions, and build size. See `references/acceptance-tests.md`.
9. **Deployment**: For static hosting, use a browser-only map and public client-safe feeds or an approved remote API. For persisted ingest/replay, require a separate persistent server/database (Node plus SQLite is one suitable architecture); do not claim a static host provides this automatically. Review hosting asset limits and secret handling. Provide deployed URL only after verified publish.

## Output artifacts

Produce an app or patch when code tools are available, plus README, source inventory, map layer registry, adapter contracts, configuration example, verification report, and deployment instructions. Provide precise files changed and test results. If tools cannot access the source or deploy, deliver a clearly labeled starter/template and instructions instead of claiming success.

## Starter generation

The bundled `scripts/scaffold.py` creates a minimal editable MapLibre app with Boston as the default center, feature styling, event markers, and a clearly labeled sample-data mode. Use it only when local code execution is available and a starting implementation is needed. It does NOT provide live server connections or verified city building data on its own.
