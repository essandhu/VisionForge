# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-02-18)

**Core value:** Engineers can load any vision model, run it against any dataset, and immediately see where it succeeds, where it fails, why it fails, and how it performs operationally — all in one beautiful, local tool.
**Current focus:** Phase 1 — Foundation

## Current Position

Phase: 1 of 9 (Foundation)
Plan: 5 of 5 in current phase (complete)
Status: Complete — all 5 plans in Phase 1 executed
Last activity: 2026-02-19 — Plan 05 complete: Tauri icon set generated, cargo check passes

Progress: [████░░░░░░] 20%

## Performance Metrics

**Velocity:**
- Total plans completed: 4
- Average duration: 3.8 min
- Total execution time: 0.25 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 01-foundation | 4/5 | 15 min | 3.8 min |

**Recent Trend:**
- Last 5 plans: 01-05 (2 min), 01-03 (6 min), 01-02 (3 min), 01-01 (4 min)
- Trend: Stable

*Updated after each plan completion*

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [Pre-Phase 1]: Tauri 2.x (Rust + React) chosen over Electron for smaller binary and native feel
- [Pre-Phase 1]: PyTorch + ONNX Runtime dual backend — PyTorch for flexibility, ONNX for profiling analysis
- [Pre-Phase 1]: Python sidecar over embedded Python — isolates ML runtime, easier dependency management
- [Pre-Phase 1]: FastAPI + SSE for Rust-to-Python IPC (HTTP localhost, not stdio or gRPC)
- [Pre-Phase 1]: Project-based organization for all models, datasets, and runs
- [01-01]: Used SqliteConnectOptions builder (not FromStr URL) for cleaner SQLite path config on Windows
- [01-01]: Runtime sqlx::query() not compile-time sqlx::query!() to avoid DATABASE_URL requirement at build time
- [01-01]: DbPool newtype struct for Tauri managed state type uniqueness
- [01-02]: subprocess.run() used instead of os.execv() for uvicorn launch — on Windows os.execv orphans the uvicorn child when Tauri kills the bootstrap PID; subprocess.run() keeps the parent alive and OS terminates child with parent
- [01-02]: GPU detection cached at module level — CUDA init is expensive; cache invalidated via ?refresh=true on /system/info
- [01-02]: detect_compute_device() never raises — all detection paths independently wrapped so partial installs degrade gracefully
- [01-03]: SidecarState Arc cloned before .manage() so RunEvent::Exit closure can capture it — Tauri takes ownership via .manage(), cloning the inner Arc<Mutex<>> is the idiomatic workaround
- [01-03]: python/python3 fallback in spawn_sidecar — Windows uses `python`, macOS Ventura+ only has `python3`; covering both ensures cross-platform correctness
- [01-03]: Static splashscreen (no Tauri API JS imports) — Rust drives the window transition, avoiding bundler complexity for a separate HTML file
- [01-03]: Health check timeout 120s — generous first-launch budget for pip install; subsequent launches take ~2-3s as venv already exists
- [01-04]: useSidecarHealth hoisted to App.tsx and passed as prop — avoids two parallel SSE connections when both StatusDashboard and StatusBar need health state
- [01-04]: SIDECAR_URL as plain constant (not import.meta.env) — tsconfig.json lacks vite/client reference; constant is simpler and correct for fixed-port Phase 1
- [01-04]: DevConsole always mounted (not conditionally rendered) — Tauri event listeners persist in background so sidecar log accumulates before user opens the console
- [01-05]: Placeholder icon uses V polygon on slate-900 background to match the app's design language; to be replaced with branded icon before release
- [01-05]: Tauri 2.x requires explicit trait imports: use tauri::{Emitter, Manager} wherever .emit(), .manage(), .get_webview_window() are called

### Pending Todos

None yet.

### Blockers/Concerns

- [Phase 1 - RESOLVED]: Rust toolchain confirmed working — cargo check passes as of 01-05 execution
- [Phase 1 - RESOLVED]: Tauri v2 sidecar API confirmed working — tauri-plugin-shell v2 API verified functional during 01-05
- [Phase 2]: Verify HuggingFace `snapshot_download` / `hf_hub_download` API before implementing download manager
- [Phase 4]: Verify TanStack Query custom Tauri IPC adapter pattern and react-konva React 19 compatibility
- [Phase 8]: Verify ONNX Runtime quantization Python API (`onnxruntime.quantization`) against current docs — API has evolved

## Session Continuity

Last session: 2026-02-19
Stopped at: Completed 01-05-PLAN.md (all tasks complete — Phase 1 Foundation plans all executed)
Resume file: .planning/phases/02-*/02-01-PLAN.md (next phase)
