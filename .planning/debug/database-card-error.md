---
status: diagnosed
trigger: "Database card in Status Dashboard shows Error and dashes instead of actual database information"
created: 2026-02-18T00:00:00Z
updated: 2026-02-18T00:00:00Z
---

## Current Focus

hypothesis: confirmed - field name mismatch between backend response and frontend interface
test: direct code inspection of lib.rs and StatusDashboard.tsx
expecting: n/a - root cause confirmed
next_action: fix get_db_status to return fields matching DbStatus interface

## Symptoms

expected: DatabaseCard shows "Connected" badge and path/migration rows with real values
actual: DatabaseCard shows "Error" badge and dashes in all rows
errors: no runtime error thrown - invoke() succeeds but data is unreadable
reproduction: run app, open Status Dashboard, observe Database card
started: always - both files were written with mismatched contracts

## Eliminated

- hypothesis: invoke("get_db_status") throws an exception
  evidence: DatabaseCard only shows the red error paragraph when dbError state is set; the component renders rows with dashes, meaning dbStatus was set (invoke succeeded), but the fields are undefined
  timestamp: 2026-02-18T00:00:00Z

## Evidence

- timestamp: 2026-02-18T00:00:00Z
  checked: src-tauri/src/lib.rs get_db_status (lines 72-86)
  found: returns serde_json::json!({ "ok": true, "message": "Database is accessible" })
  implication: response keys are "ok" (bool) and "message" (string)

- timestamp: 2026-02-18T00:00:00Z
  checked: src/components/StatusDashboard.tsx DbStatus interface (lines 172-176)
  found: interface DbStatus { connected: boolean; path: string; migration_version: string; }
  implication: frontend reads "connected", "path", "migration_version" - none of which exist in the response

- timestamp: 2026-02-18T00:00:00Z
  checked: DatabaseCard indicator logic (line 194)
  found: dbStatus?.connected evaluates to undefined (falsy) because "ok" key is ignored
  implication: badge always renders "Error" even when the database is healthy

- timestamp: 2026-02-18T00:00:00Z
  checked: src-tauri/src/db.rs setup_db (lines 6-34)
  found: db_path is computed as app_data_dir.join("visionforge.db"); migrations run via sqlx::migrate!
  implication: the backend has access to both the db path and migration version - neither is returned by get_db_status

## Resolution

root_cause: >
  get_db_status returns { "ok": bool, "message": string } but DatabaseCard reads
  { connected: bool, path: string, migration_version: string }. The three fields
  the frontend expects are entirely absent from the backend response, so every
  field resolves to undefined, causing the "Error" badge and dashes.

fix: >
  Expand get_db_status to return the three fields DatabaseCard actually reads.
  The command already has pool access; it needs to also receive the db path
  (pass via state or re-derive it) and query the migration version from the
  _sqlx_migrations table, then return:
    { "connected": true, "path": "<resolved path>", "migration_version": "<version>" }

verification: pending
files_changed: []
