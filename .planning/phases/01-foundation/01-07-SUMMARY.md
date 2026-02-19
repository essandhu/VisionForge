---
phase: 01-foundation
plan: "07"
subsystem: database
tags: [tauri, rust, sqlx, sqlite, tauri-plugin-http, ipc, fetch]

# Dependency graph
requires:
  - phase: 01-foundation
    provides: DbPool managed state and sidecar fetch() calls in React frontend
provides:
  - get_db_status returning {connected, path, migration_version} matching DatabaseCard's DbStatus interface
  - tauri-plugin-http registered and scoped to http://127.0.0.1:8765/** enabling fetch() from WebView
affects: [02-model-management, 03-dataset-management, all phases using sidecar fetch()]

# Tech tracking
tech-stack:
  added: [tauri-plugin-http v2.5.7]
  patterns: [DbPool newtype carries both SqlitePool and db_path string for status reporting, query_scalar for single-column result without row struct]

key-files:
  created: []
  modified:
    - src-tauri/src/db.rs
    - src-tauri/src/lib.rs
    - src-tauri/Cargo.toml
    - src-tauri/capabilities/default.json

key-decisions:
  - "DbPool extended to two-tuple newtype (SqlitePool, String) — path needed by get_db_status without extra state type"
  - "query_scalar used for _sqlx_migrations version column — avoids defining a row struct for a single scalar value"
  - "CAST(version AS TEXT) in migration query — sqlx_migrations.version is INTEGER; cast ensures String decode works"
  - "HTTP permission scoped to 127.0.0.1:8765/** only — least-privilege; no wildcard origin allowed"

patterns-established:
  - "Tauri managed state structs store ancillary metadata alongside the primary resource (e.g., DbPool holds pool + path)"
  - "tauri-plugin-http required for any fetch() from WebView in Tauri 2.x; always add before implementing sidecar HTTP calls"

requirements-completed: [FOUND-03, FOUND-04]

# Metrics
duration: 2min
completed: 2026-02-19
---

# Phase 1 Plan 07: UAT Gap Closure — DB Status Shape and HTTP Plugin Summary

**Fixed DatabaseCard showing "Error" by returning {connected, path, migration_version} from get_db_status, and unblocked IPC Ping fetch() by registering tauri-plugin-http scoped to the sidecar port**

## Performance

- **Duration:** 2 min
- **Started:** 2026-02-19T05:09:33Z
- **Completed:** 2026-02-19T05:11:22Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments
- DatabaseCard now receives the correct response shape — `connected: bool`, `path: string`, `migration_version: string` — resolving the UAT Test 8 failure where all fields were `undefined`
- IPC Ping fetch() calls from the React WebView to `http://127.0.0.1:8765/*` are now routed through tauri-plugin-http and permitted, resolving UAT Test 9 "Failed to fetch" error
- DbPool struct extended to carry the database file path string, enabling status reporting without a separate managed state type
- HTTP permission scoped to sidecar address only (127.0.0.1:8765) — no wildcard origin granted

## Task Commits

Each task was committed atomically:

1. **Task 1: Fix get_db_status to return frontend-expected shape** - `1bf4756` (fix)
2. **Task 2: Install tauri-plugin-http to unblock fetch() from WebView** - `7d1cb1a` (feat)

**Plan metadata:** `(created next)`

## Files Created/Modified
- `src-tauri/src/db.rs` - DbPool struct gains String field for db_path; setup_db returns (SqlitePool, String) tuple
- `src-tauri/src/lib.rs` - setup closure destructures pool + path; get_db_status rewritten to return {connected, path, migration_version}; tauri_plugin_http::init() registered
- `src-tauri/Cargo.toml` - tauri-plugin-http = "2" added to [dependencies]
- `src-tauri/capabilities/default.json` - http:default and http:allow-fetch permissions added, scoped to 127.0.0.1:8765/**

## Decisions Made
- DbPool extended as a two-field newtype `(SqlitePool, String)` to carry the database path alongside the pool. This avoids adding a second managed state type just for the path string.
- `query_scalar::<_, String>` used to fetch the migration version from `_sqlx_migrations.version` with `CAST(version AS TEXT)` — the column is stored as INTEGER; casting to TEXT prevents type decode errors without needing a row struct.
- HTTP permission scoped strictly to `http://127.0.0.1:8765/**` — no wildcard origins, matching least-privilege Tauri security model.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None - both tasks compiled on first attempt, cargo check passed immediately after each change.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- UAT Tests 8 and 9 are now fixed: Database card will show "Connected" with real path and migration version; IPC Ping will complete end-to-end via tauri-plugin-http
- Phase 1 gap closure complete — all 4 UAT issues identified in the diagnostic run are now addressed (Tests 6+7 in plan 06, Tests 8+9 in this plan)
- Ready to re-run UAT verification before advancing to Phase 2

---
*Phase: 01-foundation*
*Completed: 2026-02-19*

## Self-Check: PASSED

- FOUND: src-tauri/src/db.rs
- FOUND: src-tauri/src/lib.rs
- FOUND: src-tauri/Cargo.toml
- FOUND: src-tauri/capabilities/default.json
- FOUND: 01-07-SUMMARY.md
- FOUND commit: 1bf4756 (Task 1)
- FOUND commit: 7d1cb1a (Task 2)
