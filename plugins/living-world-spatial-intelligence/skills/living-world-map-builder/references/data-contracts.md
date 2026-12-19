# Interoperable record contracts

Feature: `{ "id": "stable-id", "type": "Feature", "geometry": {"type":"Point", "coordinates":[-71.0589,42.3601]}, "properties": {"layer":"sensors", "label":"Example", "observed_at":"2026-12-15T00:00:00Z", "received_at":"2026-12-15T00:00:01Z", "source":"demo", "quality":"synthetic", "ttl_seconds":60} }`.

Stream event: `{ "event_id":"source:unique", "feature_id":"stable-id", "event_time":"ISO-UTC", "ingested_at":"ISO-UTC", "kind":"update|delete|alert", "payload":{}, "source":"provider", "quality":"observed|estimated|forecast|synthetic" }`.

Rules: GeoJSON uses longitude,latitude in WGS84; never silently swap ordering. Preserve authoritative CRS in adapter metadata before conversion. Record stale status by source-specific TTL. Do not project the latest known point into the future without visibly labeling estimation. Sanitize GeoJSON strings and enforce bounding boxes and payload limits.
