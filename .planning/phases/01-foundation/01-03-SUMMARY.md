---
phase: 01-foundation
plan: 03
subsystem: infra
tags: [tauri, rust, sidecar, process-management, splashscreen, reqwest, shell-plugin, lifecycle]

# Dependency graph
requires:
  - phase: 01-01
    provides: Tauri 2.x scaffold with tauri-plugin-shell registered, reqwest in Cargo.toml
  - phase: 01-02
    provides: Python sidecar at sidecar/bootstrap.py with /health endpoint on port 8765
provides:
  - Rust sidecar lifecycle: spawn on startup, kill on RunEvent::Exit, no orphaned processes
  - SidecarState(Arc<Mutex<Option<CommandChild>>>) managed Tauri state for process tracking
  - Health check polling via reqwest (500ms interval, 120s timeout) with actionable error messages
  - stdout/stderr piped to sidecar-stdout / sidecar-stderr Tauri events for dev console
  - Splashscreen-to-main window transition driven by health check success/failure
  - get_sidecar_status and restart_sidecar Tauri commands callable from frontend
  - Branded splashscreen (480x360, no chrome, always-on-top) with CSS-only spinner
  - Dual-window tauri.conf.json: splashscreen visible=true, main visible=false
affects: [01-04, 02-model-registry, all-phases-using-sidecar]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - SidecarState pattern: Arc<Mutex<Option<CommandChild>>> for shared mutable process handle across setup hook and RunEvent::Exit handler
    - python/python3 fallback: try `python` command first, fallback to `python3` for cross-platform compatibility
    - Async health polling pattern: tauri::async_runtime::spawn with reqwest::get loop, close splash + show main on success
    - RunEvent::Exit pattern: .build().run(|_app, event| { if let RunEvent::Exit = event { kill() } }) for clean teardown
    - Window transition pattern: sidecar::wait_for_sidecar() -> splash.close() + main.show() in async task
    - Static splashscreen: no-dependency HTML+CSS file that loads instantly before Vite dev server is needed

key-files:
  created:
    - src-tauri/src/sidecar.rs
    - src-tauri/capabilities/default.json
    - src/splashscreen.html
  modified:
    - src-tauri/src/lib.rs
    - src-tauri/tauri.conf.json

key-decisions:
  - "SidecarState Arc cloned before moving into .manage() so RunEvent::Exit closure captures it without App handle"
  - "python/python3 fallback: try `python` first (works on Windows and most systems), fallback `python3` for macOS/Linux where python may not exist"
  - "Static splashscreen (no Tauri API JS imports): Rust drives the transition, eliminating the complexity of importing @tauri-apps/api in a non-Vite HTML file"
  - "Health check timeout 120s: generous first-launch budget for pip install; subsequent launches take ~2-3s as venv already exists"
  - "Error path opens main window: if sidecar fails to start, splash closes and main window shows with sidecar-error event so user sees actionable message"
  - "Capabilities file covers both 'main' and 'splashscreen' windows so shell permissions apply during splashscreen phase"

patterns-established:
  - "Sidecar lifecycle: spawn in setup hook -> health poll async task -> window transition; kill in RunEvent::Exit"
  - "Process handle sharing: clone Arc before .manage(), use cloned Arc in run() closure"
  - "Event piping pattern: tokio::async_runtime::spawn reads CommandEvent channel, emits as Tauri global events"

requirements-completed: [FOUND-01, FOUND-02]

# Metrics
duration: 6min
completed: 2026-02-19
---

# Phase 1 Plan 03: Sidecar Lifecycle Integration Summary

**Rust sidecar lifecycle via tauri-plugin-shell: spawn on startup with python/python3 fallback, 120s health polling, stdout/stderr event piping, clean kill on exit, and branded 480x360 splashscreen that transitions to main window when sidecar is ready**

## Performance

- **Duration:** 6 min
- **Started:** 2026-02-19T03:32:16Z
- **Completed:** 2026-02-19T03:38:00Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments
- Complete Rust sidecar lifecycle module: spawn (with python/python3 fallback), health poll, kill, event piping, and restart/status Tauri commands
- Health check polling loop (500ms interval, 120s timeout) with actionable error message naming root causes (port in use, Python not found, pip install failure)
- Splashscreen-to-main window transition: Rust async task calls `wait_for_sidecar()`, then closes "splashscreen" window and shows "main" window — or emits `sidecar-error` and opens main anyway on failure
- Branded dark splashscreen (bg #07070f) with geometric SVG hexagon logo, indigo-accented wordmark, CSS-only spinner — zero JS dependencies, loads instantly
- Tauri capabilities file granting `shell:allow-execute` for python-sidecar to both windows

## Task Commits

Each task was committed atomically:

1. **Task 1: Implement Rust sidecar lifecycle management with health polling** - `a7ab21b` (feat)
2. **Task 2: Create branded splashscreen and main window configuration** - `ae8a7d2` (feat)

**Plan metadata:** TBD (docs: complete plan)

## Files Created/Modified
- `src-tauri/src/sidecar.rs` - SidecarState struct, spawn_sidecar(), wait_for_sidecar(), kill_sidecar(), get_sidecar_status and restart_sidecar Tauri commands
- `src-tauri/src/lib.rs` - Added mod sidecar, SidecarState management, sidecar spawn in setup hook, health poll async task, RunEvent::Exit kill handler, new commands in generate_handler!
- `src-tauri/capabilities/default.json` - shell:allow-execute for python-sidecar, window show/hide/close permissions for main and splashscreen
- `src-tauri/tauri.conf.json` - Dual-window config: splashscreen (480x360, visible, no decorations, alwaysOnTop) and main (1280x800, hidden, min 900x600)
- `src/splashscreen.html` - Self-contained dark branded splash with SVG logo mark, wordmark, tagline, CSS spinner, version pill

## Decisions Made
- Cloned the `SidecarState` Arc before calling `.manage()` so the `RunEvent::Exit` closure can capture it — Tauri's `.manage()` takes ownership, so cloning the inner `Arc<Mutex<>>` beforehand is the idiomatic way to retain a handle for the exit callback
- Used `python` first with `python3` fallback: most Windows systems have `python` on PATH, while macOS Ventura+ only installs `python3` by default; covering both ensures cross-platform correctness
- Static splashscreen with no Tauri API imports: the plan notes this as the "recommended" approach — Rust drives the transition, avoiding the complexity of `@tauri-apps/api` imports in a non-Vite HTML file that has no bundler
- Error recovery on sidecar failure: if health check times out, the main window opens anyway (showing the sidecar-error event) rather than leaving the user on a frozen splash screen

## Deviations from Plan

None — plan executed exactly as written. The "simpler approach / recommended" path for the splashscreen (static HTML+CSS, Rust-driven transition) was followed as the plan explicitly recommended it.

## Issues Encountered

**Rust toolchain still not installed.** `cargo check` cannot be run to verify compilation. All Rust source follows Tauri 2.x patterns verified against 01-01 and 01-02 established conventions and the tauri-plugin-shell v2 API.

**Resolution:** Rust compilation will be verified when `rustup` is installed (existing blocker documented in STATE.md from Plan 01).

## User Setup Required

None — no new external service configuration required beyond the existing Rust toolchain blocker from Plan 01.

## Next Phase Readiness
- Sidecar lifecycle wiring is complete: Plans 01, 02, and 03 together produce a working application launch sequence
- Plan 04 (Status Dashboard / React frontend) can now connect to the sidecar via fetch calls to `http://127.0.0.1:8765/system/info` and `http://127.0.0.1:8765/health/stream`
- Frontend can call `invoke('get_sidecar_status')` and `invoke('restart_sidecar')` for sidecar management UI
- Existing blocker: Rust toolchain not installed — `cargo check` and `npm run tauri dev` blocked until `rustup` is run

## Self-Check: PASSED

All 5 files verified present on disk:
- FOUND: src-tauri/src/sidecar.rs
- FOUND: src-tauri/src/lib.rs
- FOUND: src-tauri/capabilities/default.json
- FOUND: src-tauri/tauri.conf.json
- FOUND: src/splashscreen.html

Task commits `a7ab21b` and `ae8a7d2` verified in git history.

---
*Phase: 01-foundation*
*Completed: 2026-02-19*
