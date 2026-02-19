# Phase 1: Foundation - Context

**Gathered:** 2026-02-18
**Status:** Ready for planning

<domain>
## Phase Boundary

Tauri 2.x desktop shell with Python sidecar lifecycle management, streaming IPC protocol (FastAPI + SSE), SQLite schema with migrations, and GPU detection with CPU fallback. Cross-platform: Windows, macOS, Linux.

</domain>

<decisions>
## Implementation Decisions

### Python environment
- Require user-installed Python 3.10+ — do NOT bundle Python runtime
- App creates and manages its own venv in app data directory on first launch
- Also allow users to point to an existing Python environment via settings (power users with custom CUDA setups)
- Target audience is ML engineers who already have Python installed

### First-launch experience
- Branded splash screen with VisionForge logo while sidecar initializes — hide the plumbing
- Phase 1 main screen is a system status view (developer-facing diagnostic) showing sidecar health, GPU info, database status, IPC connectivity
- This status view is the Phase 1 landing page; Phase 9 replaces it with the full dashboard

### Error and fallback behavior
- CPU fallback uses a subtle indicator — small badge or status bar note saying "CPU mode", don't alarm the user
- Hidden developer console accessible via keyboard shortcut (e.g., Ctrl+Shift+D) showing IPC messages, sidecar logs, errors
- Critical errors are technical and honest with actionable steps: tell the user exactly what went wrong and how to fix it (e.g., "Sidecar failed to start: port 8765 in use. Kill the process or change the port.")

### Hardware status display
- Full specs: GPU name, VRAM, CUDA version, driver version, CPU model, RAM, Python version, PyTorch version, ONNX Runtime version
- After Phase 1, hardware info lives in: compact GPU/CPU badge in persistent status bar + full details in a settings/about page

### Claude's Discretion
- Dependency installation UX on first launch (wizard vs background install)
- Acceptable splash screen / startup duration
- Visual polish level for Phase 1 (dark theme now vs functional only)
- Sidecar crash recovery strategy (auto-restart vs notify)
- Live IPC health indicator vs static connected/disconnected status
- Hardware refresh mechanism (manual button vs auto-detect)
- Python-not-found error handling UX (guide screen vs blocking error)

</decisions>

<specifics>
## Specific Ideas

- System status view should feel like a diagnostic dashboard — the kind of thing an ML engineer would appreciate seeing
- Error messages should respect the user's intelligence — no "oops something went wrong" hand-waving

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 01-foundation*
*Context gathered: 2026-02-18*
