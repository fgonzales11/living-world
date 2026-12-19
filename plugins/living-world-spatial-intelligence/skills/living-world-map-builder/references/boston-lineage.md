# SI Boston implementation guide

Source inspected at si-boston commit b879bb8. Paths below are checkout-relative. Recheck the working tree before editing. Registry entries, local caches and hosted services have independent lifecycles.

## Local MCP

The living-world server uses stdio with uv and Python 3.11+. It reads ~/git/si-boston by default. Set SI_BOSTON_ROOT in the server environment to select another checkout. First launch may download the pinned MCP SDK. The tools read local files only. If the host lacks local MCP support, use the source paths below and label any checks you cannot run.

- Use list_cities to distinguish city configurations from ordered atlas targets. Use inspect_city with the exact city_id to check center, bounds, camera presets and tile identity in data/<id>/city. Custom TILES_DIR and BUILT_DIR need separate checks.
- Use project_point with city_id, lat and lon for local x and z in metres. See shared/geo.ts and tools/bake/geo.py. East is positive x, south is positive z and height is y. Check in_bounds before placing objects.
- Use search_sources with city_id, optional query and zero-based offset. For example, search boston for MBTA. Page by 20. Check current health separately.
- Use audit_atlas before batch export. Matching entries satisfy the cache checks in streaming/export-atlas.mjs. A changed recipe can still require a rebake. Never infer geometry quality from cache matches.

## Where to change the application

1. Start with docs/NEW_CITY.md, cities/<id>/city.json and shared/city.ts. Set CITY for both build and runtime. For a local run with prepared data, export CITY first, then set TILES_DIR and DATA_DIR to data/$CITY and run npm run dev. An unset CITY selects Boston. Preserve unique bakes before fetching replacement tiles.
2. Trace Three.js rendering through web/src/engine/engine.ts, tiles.ts, ground.ts, buildings.ts and camera.ts. Find controls in web/src/ui/app.ts. For San Francisco Walk and Drive see web/src/ui/sf-street.ts and tools/build-sf-waterfront.mjs. Rebuild from the sibling san-francisco-waterfront project after scene edits.
3. Follow shared/model.ts and server/src/core/adapter.ts. In server/src/core/load.ts, city adapters and registry records override engine IDs. Place city entries under cities/<id>/adapters and registry, global ones under server/src/adapters and registry/ at checkout root. Keep cross-source rules in cities/<id>/rules.ts. Check attribution and limitations before enabling a source.
4. Trace server/src/main.ts and server/src/core/stream.ts to web/src/live/store.ts. Server-sent events s, d and t carry snapshots, deltas and clock updates. Check /api/health, /api/sources and /api/snapshot on the appropriate service. For playback inspect /api/history/range, /api/history/block and /api/history/context. Check ROLE and the active storage backend in core/db.ts and core/pg.ts. A web process can depend on a separate poller.
5. For streamed US places, streaming/atlas-places.txt supplies both streaming/city-menu.sh and streaming/export-atlas.mjs. Use slug|name|lat|lon|half_width_km|label with an unsuffixed slug. Multiply full width in miles by 0.804672 for half-width in km. Keep the combined SF and Santa Cruz frame unless asked to change it.
6. With prepared tiles and Node Zstandard support use npm run export-html -- "release/$CITY.html" or npm run export-atlas. Check tools/export-html.mjs, web/src/standalone/pack.ts and web/src/offline.ts. Standalone mode skips the live connection. Test from disk offline, switch each atlas entry and verify visible geometry and camera controls.
7. Run npm run typecheck and relevant Vitest suites in tests/ with the selected CITY. Check docs/DEPLOY.md, Dockerfile, tenants/ and vercel.json for hosted routing. Confirm the actual city, tiles and feed freshness on the requested hostname before reporting a live result.
