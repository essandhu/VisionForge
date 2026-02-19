# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-02-18)

**Core value:** Engineers can load any vision model, run it against any dataset, and immediately see where it succeeds, where it fails, why it fails, and how it performs operationally — all in one beautiful, local tool.
**Current focus:** Phase 1 — Foundation

## Current Position

Phase: 1 of 9 (Foundation)
Plan: 2 of 4 in current phase
Status: In progress
Last activity: 2026-02-19 — Plan 01 complete: Tauri 2.x scaffold with React/Vite/Tailwind and SQLite WAL database (executed retroactively — Plan 02 was completed first)

Progress: [██░░░░░░░░] 10%

## Performance Metrics

**Velocity:**
- Total plans completed: 2
- Average duration: 3.5 min
- Total execution time: 0.12 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 01-foundation | 2/4 | 7 min | 3.5 min |

**Recent Trend:**
- Last 5 plans: 01-02 (3 min), 01-01 (4 min)
- Trend: —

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

### Pending Todos

None yet.

### Blockers/Concerns

- [Phase 1 - ACTIVE]: Rust toolchain not installed on dev machine — cargo check/tauri build cannot run until rustup is installed (https://rustup.rs/)
- [Phase 1]: Verify exact Tauri v2 sidecar API (`tauri-plugin-shell` v2) — training data reflects v1 patterns; API changed between versions
- [Phase 2]: Verify HuggingFace `snapshot_download` / `hf_hub_download` API before implementing download manager
- [Phase 4]: Verify TanStack Query custom Tauri IPC adapter pattern and react-konva React 19 compatibility
- [Phase 8]: Verify ONNX Runtime quantization Python API (`onnxruntime.quantization`) against current docs — API has evolved

## Session Continuity

Last session: 2026-02-19
Stopped at: Completed 01-01-PLAN.md — Tauri scaffold + SQLite foundation complete (retroactive execution)
Resume file: .planning/phases/01-foundation/01-03-PLAN.md
