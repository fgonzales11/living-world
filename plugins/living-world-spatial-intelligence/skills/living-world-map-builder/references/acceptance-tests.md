# Minimum acceptance tests

- Deterministic sample data and valid GeoJSON coordinates; fail malformed/invalid CRS inputs.
- Map initial load, viewport interaction, layer toggles, selection, and search.
- Mouse, keyboard, and touch gestures work; no unsupported-touch crash after long idle.
- Live stream update, duplicate ID idempotency, reconnect, timeout, and stale-feed indication.
- Time scrub across DST boundary using UTC, late-arriving events, deletes, pause/resume, and live catch-up.
- Distinguish source observations from interpolated/forecast/synthetic values.
- Feature count and visual responsiveness under large datasets, measured on mobile.
- Dataset and bundle size within *currently verified* hosting limits; failure path for network/asset fetch.
- No keys embedded in client assets; only permitted data sharing; credits and source URLs retained.
- Deployment smoke test and explicit list of passed, failed, skipped tests.
