# Reference architecture

Browser map (MapLibre GL JS / Cesium or existing project renderer)
  - view state, terrain/buildings, 2D/3D layers, selection and search
  - legend, health/freshness panel, time controls, alerts
  - feature state and mobile/touch-safe controls
      |
Normalized client API: /layers, /features?bbox=, /events?from=&to=, /health, /stream
      |
Ingestion/normalization service
  - provider-specific adapters, auth, validation, geocoding, deduplication
  - snapshot and event store; timestamps and provenance preserved
      |
Spatial/time indexes: SQLite + spatial extensions for small projects; PostGIS/Timescale or analogous scale-out when needed.

For static-only hosting, move stateful services elsewhere and document the interface. Live mode is not equivalent to animating synthetic records. Keep spatial geometry and temporal events as separately versioned datasets, and tie them together with stable feature IDs. Apply geospatial licensing and privacy rules per provider.

Useful layers: roads/places, 3D buildings, terrain, weather/environment, aircraft or mobility, utilities and outages, sensors/telemetry, risk forecasts, scenario plans. Integrate only data layers supported by actual sources and permissions.
