# Network Atlas V2 reference and implementation record

2026-12-25 · Independent portfolio project (simulated telemetry)

## Sources actually examined

- Future Yard, https://github.com/5758703/future-yard-digital-twin, Apache-2.0. Original source downloaded into the separate research workspace and built; twelve original unit checks passed on 2026-12-24; its genuine WebGL screenshot was inspected. `src/data/campus.js` uses stable building, floor, room and device identifiers with explicit parent coordinates; `src/components/CampusScene.vue` binds spatial identity to selectable objects, projects 3D labels to viewport coordinates, switches semantic levels and eases camera/target positions. `src/composables/useTwin.js` centralizes navigation and data state. This is architecture inspiration for the separate Network Atlas simulation, not a claim to the upstream implementation. The actual Chinese dashboard and geometry were rejected as visual references. License retained as a reference; no original branded models or media are bundled.
- Bruno Simon 2025, https://github.com/brunosimon/folio-2025, MIT source. Prior investigation confirmed the actual official repo/HTML and noted the high-quality custom scene/render loop; it is a broad aspirational visual reference. This release is original direct Three.js geometry, not a claim to reusing Bruno's renderer or assets.
- Original design target: three original generated concept images (campus, hall, device) are **design goals, not runtime captures**. They contain illustrative labels/metrics. Actual application uses a consistent modeled 2 halls, 24 racks, 96 devices, 2,304 port identifiers with stable parents and deterministic simulated telemetry.
- V1: independently implemented, previously delivered. Its single-room model, ECharts and event state are the baseline. V2 uses an isolated project directory. No modifications to the user's existing repositories or public site.

## Technical goals for the increment

Full-screen spatial exploration, warm practical industrial architecture, sparse native HTML chrome and a real ECharts chart driven by the same data as physical devices. Keep precision, visual selection and portfolio usability; avoid mockups presented as implementation. Original geometry and visual styles, no external media and no sound.

The new simulation uses deterministic seeded noise per time/device/channel, bounded traffic, and events that update only an affected device before aggregation. Ports use deterministic weights (including idle ports) and are derived lazily from the device history so traffic sums exactly; no duplicate port streams. Device / rack / hall / campus traffic, health, loss and latency are aggregated, incidents preserve their original occurrence time. The user can trigger and recover synthetic outages and congestion. No real infrastructure, real deployment, business metrics or customer data are claimed.

## Evidence

See docs/source-baselines.json for observed upstream default-branch SHAs (not a guarantee that a previously downloaded ZIP was that exact revision). See docs/daily-2026-12-27.md and the included QA reports for validated V2.2 evidence and limitations.
