---
status: diagnosed
phase: 01-foundation
source: 01-01-SUMMARY.md, 01-02-SUMMARY.md, 01-03-SUMMARY.md, 01-04-SUMMARY.md, 01-05-SUMMARY.md
started: 2026-02-19T04:40:00Z
updated: 2026-02-19T05:10:00Z
---

## Current Test
<!-- OVERWRITE each test - shows where we are -->

[testing complete]

## Tests

### 1. App Build & Launch
expected: Running `npm run tauri dev` compiles the Rust backend and opens a window. The build completes without icon-related or trait-import errors.
result: pass

### 2. Splashscreen
expected: A 480x360 window appears with no title bar decorations, dark background (~#07070f), a geometric hexagon SVG logo, "VisionForge" wordmark, and a CSS spinner animation.
result: issue
reported: "splashscreen never appears, app goes straight to dashboard"
severity: major

### 3. Splashscreen-to-Main Window Transition
expected: After the Python sidecar health check succeeds (up to 120s on first launch for pip install), the splashscreen closes and the main window (1280x800) appears. If the sidecar fails to start, the main window still opens (no frozen splash).
result: skipped
reason: Splashscreen never appears (blocked by Test 2)

### 4. Dark Theme
expected: The main window has a dark background (near-black gray-950) with light gray text. The entire UI consistently uses dark styling — no white flashes or light-colored sections.
result: pass

### 5. Status Dashboard - Sidecar Health Card
expected: A card labeled "Sidecar" shows a live connection status (green "Connected" indicator when healthy, red "Disconnected" when not). Status updates in real time via SSE stream without manual refresh.
result: pass

### 6. Status Dashboard - GPU/Compute Card
expected: A card shows GPU information: if CUDA GPU is present, shows GPU name, VRAM, and CUDA version. If no GPU, shows "CPU" as the compute device. Never crashes regardless of hardware.
result: pass

### 7. Status Dashboard - System Specs Card
expected: A card shows system specs: CPU model, core/thread count, total RAM, Python version, and library versions (PyTorch, ONNX Runtime).
result: issue
reported: "system card is stuck on 'Loading system info...', relevant system information is never displayed"
severity: major

### 8. Status Dashboard - Database Card
expected: A card shows SQLite database status indicating the database initialized successfully.
result: issue
reported: "the database card shows 'Error' and dashes instead of actual database info"
severity: major

### 9. Status Dashboard - IPC Ping Test
expected: A card or button allows sending a ping to the Python sidecar. Clicking it sends a request and shows the round-trip response confirming end-to-end IPC works (React -> Tauri -> Python sidecar -> back).
result: issue
reported: "Result is error text with 'Failed to fetch' message below the button"
severity: major

### 10. Status Bar
expected: A fixed 32px bar at the bottom of the window shows a GPU badge (CUDA, MPS, or CPU), a live sidecar connection indicator (green dot when connected), and a keyboard shortcut hint.
result: pass

### 11. Developer Console (Ctrl+Shift+D)
expected: Pressing Ctrl+Shift+D toggles a slide-in panel from the bottom showing timestamped sidecar log entries (stdout/stderr). The log has source filter buttons and auto-scrolls to newest entries.
result: pass

### 12. Clean Process Shutdown
expected: Closing the app window terminates the Python sidecar process cleanly. After closing, no orphaned Python/uvicorn processes remain running (check via Task Manager or `tasklist | findstr python`).
result: pass

## Summary

total: 12
passed: 7
issues: 4
pending: 0
skipped: 1

## Gaps

- truth: "A 480x360 splashscreen window appears with dark background, hexagon SVG logo, VisionForge wordmark, and CSS spinner"
  status: failed
  reason: "User reported: splashscreen never appears, app goes straight to dashboard"
  severity: major
  test: 2
  root_cause: "In Tauri 2.x dev mode, splashscreen.html in src/ is not served by Vite. The window url 'splashscreen.html' resolves to http://localhost:1420/splashscreen.html which doesn't exist. Window opens blank/invisible, appearing as if splashscreen was skipped."
  artifacts:
    - path: "src/splashscreen.html"
      issue: "Located in src/ instead of public/ — Vite dev server does not serve it"
    - path: "src-tauri/tauri.conf.json"
      issue: "Window url 'splashscreen.html' resolves via devUrl in dev mode"
  missing:
    - "Move src/splashscreen.html to public/splashscreen.html so Vite serves it at root"
  debug_session: ".planning/debug/splashscreen-skipped-on-dev.md"
- truth: "System specs card shows CPU model, core/thread count, total RAM, Python version, and library versions"
  status: failed
  reason: "User reported: system card is stuck on 'Loading system info...', relevant system information is never displayed"
  severity: major
  test: 7
  root_cause: "CORS misconfiguration — sidecar/main.py lists 'https://tauri.localhost' but Tauri 2.x on Windows sends requests from 'http://tauri.localhost' (HTTP not HTTPS). WebView2 blocks the response. The catch block receives an empty error message, which is falsy, so no error banner renders and the card stays on its loading placeholder forever."
  artifacts:
    - path: "sidecar/main.py"
      issue: "allow_origins has 'https://tauri.localhost' but missing 'http://tauri.localhost'"
    - path: "src/hooks/useSystemInfo.ts"
      issue: "catch block sets empty string error which is falsy — silent failure"
  missing:
    - "Add 'http://tauri.localhost' to CORS allow_origins in sidecar/main.py"
    - "Guard against empty error messages in useSystemInfo.ts catch block"
  debug_session: ".planning/debug/system-card-stuck-loading.md"
- truth: "Database card shows SQLite database status indicating successful initialization"
  status: failed
  reason: "User reported: the database card shows 'Error' and dashes instead of actual database info"
  severity: major
  test: 8
  root_cause: "Type mismatch between Rust command and React component. get_db_status returns {ok: bool, message: string} but DatabaseCard reads {connected: bool, path: string, migration_version: string}. All expected fields are undefined at runtime, so connected is falsy (shows 'Error') and path/migration_version show dashes."
  artifacts:
    - path: "src-tauri/src/lib.rs"
      issue: "get_db_status returns {ok, message} — wrong field names for frontend"
    - path: "src/components/StatusDashboard.tsx"
      issue: "DatabaseCard expects {connected, path, migration_version} — none match backend"
  missing:
    - "Update get_db_status to return {connected: bool, path: string, migration_version: string}"
    - "Add DB path to managed state so command can include it"
    - "Query _sqlx_migrations table for migration version"
  debug_session: ".planning/debug/database-card-error.md"
- truth: "IPC ping button sends request to sidecar and shows round-trip response confirming end-to-end IPC works"
  status: failed
  reason: "User reported: Result is error text with 'Failed to fetch' message below the button"
  severity: major
  test: 9
  root_cause: "tauri-plugin-http is not installed. Tauri 2.x intercepts all fetch() calls from the webview and routes them through its plugin security layer. Without the HTTP plugin registered and granted in capabilities, every outbound fetch() is silently blocked. EventSource (SSE) is unaffected because it's a native browser API that Tauri does not intercept."
  artifacts:
    - path: "src-tauri/Cargo.toml"
      issue: "tauri-plugin-http is not listed as a dependency"
    - path: "src-tauri/src/lib.rs"
      issue: "No .plugin(tauri_plugin_http::init()) in builder chain"
    - path: "src-tauri/capabilities/default.json"
      issue: "No http:* permissions granted"
  missing:
    - "Add tauri-plugin-http = '2' to Cargo.toml dependencies"
    - "Add .plugin(tauri_plugin_http::init()) to builder in lib.rs"
    - "Add http:default and http:allow-fetch scoped to 127.0.0.1:8765 in capabilities"
  debug_session: ".planning/debug/ipc-ping-failed-to-fetch.md"
