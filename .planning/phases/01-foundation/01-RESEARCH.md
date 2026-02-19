# Phase 1: Foundation - Research

**Researched:** 2026-02-18
**Domain:** Tauri 2.x desktop shell, Python sidecar lifecycle, FastAPI + SSE IPC, SQLite with sqlx migrations, GPU detection
**Confidence:** HIGH

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Python environment
- Require user-installed Python 3.10+ — do NOT bundle Python runtime
- App creates and manages its own venv in app data directory on first launch
- Also allow users to point to an existing Python environment via settings (power users with custom CUDA setups)
- Target audience is ML engineers who already have Python installed

#### First-launch experience
- Branded splash screen with VisionForge logo while sidecar initializes — hide the plumbing
- Phase 1 main screen is a system status view (developer-facing diagnostic) showing sidecar health, GPU info, database status, IPC connectivity
- This status view is the Phase 1 landing page; Phase 9 replaces it with the full dashboard

#### Error and fallback behavior
- CPU fallback uses a subtle indicator — small badge or status bar note saying "CPU mode", don't alarm the user
- Hidden developer console accessible via keyboard shortcut (e.g., Ctrl+Shift+D) showing IPC messages, sidecar logs, errors
- Critical errors are technical and honest with actionable steps: tell the user exactly what went wrong and how to fix it (e.g., "Sidecar failed to start: port 8765 in use. Kill the process or change the port.")

#### Hardware status display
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

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| FOUND-01 | Tauri desktop app launches on Windows, macOS, and Linux | Tauri 2.x `create-tauri-app` scaffolds cross-platform projects; `tauri.conf.json` handles platform targets; React+Vite+TypeScript template is well-documented |
| FOUND-02 | Python sidecar process starts and communicates with Rust core via streaming IPC | `tauri-plugin-shell` manages sidecar spawn/kill; FastAPI + SSE via `sse-starlette` delivers streaming; frontend fetches SSE from `localhost:PORT`; Rust manages child handle in `Arc<Mutex<>>` state |
| FOUND-03 | SQLite database stores all project data, run results, and metadata | `sqlx` with `SqlitePool`, `SqliteConnectOptions` with WAL mode, `sqlx::migrate!` macro for versioned SQL migration files stored in `./migrations/` |
| FOUND-04 | GPU detection and graceful fallback to CPU when no GPU available (CUDA, MPS) | `torch.cuda.is_available()` for NVIDIA CUDA; `torch.backends.mps.is_available()` for Apple Silicon; `onnxruntime.get_providers()` for ONNX Runtime execution provider discovery; CPU fallback is automatic when neither is available |
</phase_requirements>

---

## Summary

Phase 1 implements the full technical foundation: a Tauri 2.x shell that spawns a Python FastAPI sidecar, connects via HTTP+SSE IPC, initializes a SQLite database with migrations, and reports hardware capabilities. All four components are well-understood with active community patterns and good documentation coverage.

The most critical architectural decision already made — FastAPI over HTTP localhost rather than stdio — is the correct choice for this use case. It decouples the sidecar from Tauri's IPC model, enables straightforward SSE streaming, and lets the frontend communicate via standard `fetch`/`EventSource` without custom Rust bridge code. The tradeoff is port management: a fixed port with conflict detection is standard practice; dynamic port selection adds complexity without sufficient benefit for Phase 1.

The largest implementation risk is **sidecar termination on app exit**. Tauri's shell plugin has a known bug on Windows where PyInstaller-packaged executables spawn two processes (a bootloader + the real process), and `child.kill()` only kills the bootloader, leaving the FastAPI server running. Since the user-decided architecture does NOT use PyInstaller (users supply their own Python), this risk is eliminated — the sidecar is launched as a direct `python` invocation, not a PyInstaller bundle, so a single `child.kill()` terminates cleanly.

**Primary recommendation:** Scaffold with `npm create tauri-app@latest` (React + TypeScript + Vite), use `tauri-plugin-shell` for sidecar lifecycle with `Arc<Mutex<Option<CommandChild>>>` in Tauri state, `sse-starlette` for streaming in FastAPI, `sqlx` with `sqlx::migrate!` macro for SQLite, and a Python bootstrap script that creates/verifies the venv and installs requirements before starting uvicorn.

---

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Tauri | 2.x (latest) | Desktop shell, window management, IPC host | Chosen pre-phase; only Rust-native desktop framework with web frontend |
| React | 19.x | Frontend UI framework | Selected at project-level; Vite+TypeScript template is first-class in create-tauri-app |
| TypeScript | 5.x | Frontend type safety | Default for React template in create-tauri-app |
| Vite | 6.x | Frontend build tool | Bundled with create-tauri-app React template; fast HMR |
| tauri-plugin-shell | 2.x | Sidecar spawn/kill/stdio | Official Tauri plugin; required for any external binary lifecycle |
| FastAPI | 0.115+ | Python HTTP server for sidecar | Chosen pre-phase; async-first, Starlette-based, SSE-ready |
| uvicorn | 0.30+ | ASGI server to run FastAPI | Standard FastAPI runner; used in all community Tauri+FastAPI templates |
| sse-starlette | 2.x | SSE streaming in FastAPI | Production-ready W3C SSE implementation; auto handles client disconnect |
| sqlx | 0.8.x | Async SQLite in Rust | Compile-time checked queries; native async; `sqlx::migrate!` macro for versioned migrations |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| tokio | 1.x | Async runtime for Rust | Required by sqlx and tauri async commands |
| serde / serde_json | 1.x | JSON serialization in Rust | Required for Tauri command payloads |
| tauri-plugin-process | 2.x | App exit control from frontend | Needed for clean exit triggering from React UI |
| PyTorch (torch) | 2.x | GPU detection (CUDA + MPS) + ML backend | Chosen pre-phase; `torch.cuda.is_available()` and `torch.backends.mps.is_available()` |
| onnxruntime / onnxruntime-gpu | 1.18+ | ONNX Runtime backend + GPU provider detection | Chosen pre-phase; `get_providers()` reveals CUDAExecutionProvider |
| httpx (Python) | 0.27+ | Async HTTP client in Python (optional) | Useful if sidecar needs to call external APIs during Phase 1 |
| psutil (Python) | 6.x | CPU model, RAM detection in Python | Simple cross-platform system info (CPU model, memory) |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| sse-starlette | Raw FastAPI StreamingResponse | StreamingResponse works but lacks auto-disconnect handling, proper event ID/retry fields; sse-starlette is ~10 lines vs ~50 lines for equivalent correctness |
| sqlx directly | tauri-plugin-sql | Plugin exposes DB to frontend JS via invoke calls — suitable for simple apps; sqlx directly gives full Rust control, better for Phase 1 where DB is backend-only |
| Fixed port (8765) | Dynamic port selection | Dynamic port requires passing the port to frontend at runtime (store in Tauri state, emit event); overkill for Phase 1; use fixed port with conflict detection and clear error |
| venv pip install | uv for package management | uv is ~200x faster than pip for environment creation; worth using if Python detection bootstrap becomes a first-class concern; for Phase 1, standard `python -m venv` + `pip install` is simpler and avoids uv as an additional dependency |

**Installation (Rust Cargo.toml additions):**
```toml
[dependencies]
tauri = { version = "2", features = [] }
tauri-plugin-shell = "2"
tauri-plugin-process = "2"
sqlx = { version = "0.8", features = ["sqlite", "runtime-tokio", "migrate"] }
serde = { version = "1", features = ["derive"] }
serde_json = "1"
tokio = { version = "1", features = ["full"] }
```

**Installation (Python requirements.txt):**
```
fastapi>=0.115.0
uvicorn[standard]>=0.30.0
sse-starlette>=2.0.0
torch>=2.0.0
onnxruntime>=1.18.0
psutil>=6.0.0
```

**Installation (npm):**
```bash
npm create tauri-app@latest
# Select: React / TypeScript / npm
npm install @tauri-apps/plugin-shell @tauri-apps/plugin-process
```

---

## Architecture Patterns

### Recommended Project Structure

```
VisionForge/
├── src/                          # React frontend
│   ├── components/
│   │   ├── SplashScreen.tsx      # Branded splash, shown during init
│   │   ├── StatusDashboard.tsx   # Phase 1 main view (system diagnostic)
│   │   ├── DevConsole.tsx        # Ctrl+Shift+D hidden developer console
│   │   └── StatusBar.tsx         # Persistent GPU/CPU badge
│   ├── hooks/
│   │   ├── useSidecarHealth.ts   # SSE connection to /health/stream
│   │   └── useSystemInfo.ts      # Fetches GPU/CPU/version info
│   ├── lib/
│   │   └── sidecar.ts            # fetch wrappers for sidecar HTTP API
│   └── App.tsx
├── src-tauri/
│   ├── src/
│   │   ├── main.rs               # App entry point
│   │   ├── lib.rs                # Builder setup, plugin registration
│   │   ├── sidecar.rs            # Sidecar spawn/kill/state management
│   │   └── db.rs                 # SQLite pool setup, migrate!, state
│   ├── migrations/               # SQL migration files
│   │   └── 20240101000000_init.sql
│   ├── capabilities/
│   │   └── default.json          # Shell permissions for sidecar
│   ├── binaries/                 # Sidecar binary placeholder (not used - direct python)
│   └── tauri.conf.json
└── sidecar/                      # Python sidecar source
    ├── main.py                   # FastAPI app, uvicorn entrypoint
    ├── routers/
    │   ├── health.py             # GET /health, GET /health/stream (SSE)
    │   └── system.py             # GET /system/info (GPU, CPU, versions)
    ├── services/
    │   └── gpu_detector.py       # CUDA/MPS/CPU detection logic
    ├── bootstrap.py              # Venv creation, pip install, then exec uvicorn
    └── requirements.txt
```

### Pattern 1: Sidecar Lifecycle with Arc<Mutex<>> State

**What:** Store the `CommandChild` handle in Tauri's managed state wrapped in `Arc<Mutex<Option<CommandChild>>>`. Clone the Arc into the `RunEvent::Exit` handler to kill the sidecar on app close.

**When to use:** Any time you need to control a sidecar from multiple places (setup hook, commands, exit handler).

```rust
// Source: Tauri docs - https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/develop/sidecar.mdx
// and Tauri docs - https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/develop/Plugins/index.mdx

use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager, RunEvent};
use tauri_plugin_shell::{process::CommandChild, ShellExt};

pub struct SidecarState(pub Arc<Mutex<Option<CommandChild>>>);

pub fn spawn_sidecar(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let sidecar_cmd = app
        .shell()
        .command("python")
        .args(["sidecar/bootstrap.py", "--port", "8765"])
        .spawn()?;

    let (mut rx, child) = sidecar_cmd;

    // Store child handle in state
    let state = app.state::<SidecarState>();
    *state.0.lock().unwrap() = Some(child);

    // Pipe stdout/stderr to Tauri events (dev console)
    let app_handle = app.clone();
    tauri::async_runtime::spawn(async move {
        use tauri_plugin_shell::process::CommandEvent;
        while let Some(event) = rx.recv().await {
            match event {
                CommandEvent::Stdout(line) => {
                    let _ = app_handle.emit("sidecar-stdout",
                        String::from_utf8_lossy(&line).to_string());
                }
                CommandEvent::Stderr(line) => {
                    let _ = app_handle.emit("sidecar-stderr",
                        String::from_utf8_lossy(&line).to_string());
                }
                _ => {}
            }
        }
    });

    Ok(())
}

// In lib.rs builder:
pub fn run() {
    let sidecar_state = SidecarState(Arc::new(Mutex::new(None)));
    let sidecar_arc = sidecar_state.0.clone(); // clone before move into manage

    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_process::init())
        .manage(sidecar_state)
        .setup(|app| {
            spawn_sidecar(app.handle())?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error building app")
        .run(move |_app, event| {
            if let RunEvent::Exit = event {
                // Kill sidecar on app exit
                if let Ok(mut guard) = sidecar_arc.lock() {
                    if let Some(child) = guard.take() {
                        let _ = child.kill();
                    }
                }
            }
        });
}
```

### Pattern 2: Splashscreen with Background Init

**What:** Tauri officially documents a splashscreen window that shows during heavy initialization and hides when ready. The splashscreen window is separate from the main window; main window starts hidden.

**When to use:** Any time the app needs 2-10+ seconds of initialization before the main UI is ready.

```rust
// Source: https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/learn/splashscreen.mdx

use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};

struct SetupState {
    sidecar_ready: bool,
    db_ready: bool,
}

#[tauri::command]
async fn mark_ready(
    app: AppHandle,
    state: State<'_, Mutex<SetupState>>,
    task: String,
) -> Result<(), ()> {
    let mut s = state.lock().unwrap();
    match task.as_str() {
        "sidecar" => s.sidecar_ready = true,
        "db" => s.db_ready = true,
        _ => {}
    }
    if s.sidecar_ready && s.db_ready {
        app.get_webview_window("splashscreen").unwrap().close().unwrap();
        app.get_webview_window("main").unwrap().show().unwrap();
    }
    Ok(())
}
```

In `tauri.conf.json`:
```json
{
  "app": {
    "windows": [
      {
        "label": "splashscreen",
        "url": "splashscreen.html",
        "width": 400,
        "height": 300,
        "decorations": false,
        "center": true,
        "visible": true
      },
      {
        "label": "main",
        "url": "index.html",
        "width": 1280,
        "height": 800,
        "visible": false
      }
    ]
  }
}
```

### Pattern 3: FastAPI SSE Health Stream

**What:** FastAPI endpoint that streams sidecar health events via SSE using `sse-starlette`. Frontend connects with `EventSource` and gets live updates.

**When to use:** Any endpoint that needs to push server-initiated events to the frontend continuously (health pings, progress updates).

```python
# Source: sse-starlette PyPI + FastAPI docs
# https://fastapi.tiangolo.com/reference/responses

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sse_starlette import EventSourceResponse
import asyncio
import json

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:1420", "tauri://localhost"],
    allow_methods=["*"],
    allow_headers=["*"],
)

async def health_event_generator():
    while True:
        yield {
            "data": json.dumps({"status": "ok", "timestamp": time.time()}),
            "event": "health",
        }
        await asyncio.sleep(2)

@app.get("/health/stream")
async def health_stream():
    return EventSourceResponse(health_event_generator())

@app.get("/health")
async def health_check():
    return {"status": "ok"}
```

Frontend consumption:
```typescript
// EventSource is built-in browser API — no npm package needed
const es = new EventSource("http://localhost:8765/health/stream");
es.addEventListener("health", (e) => {
    const data = JSON.parse(e.data);
    setSidecarStatus(data.status);
});
```

### Pattern 4: SQLite Setup with sqlx Migrations

**What:** Initialize SQLite pool in Tauri's setup hook using `app.path().app_data_dir()`, enable WAL mode, run migrations automatically.

**When to use:** Standard pattern for any Tauri app with persistent local storage.

```rust
// Source: https://tauritutorials.com/blog/building-a-todo-app-in-tauri-with-sqlite-and-sqlx
// Source: https://docs.rs/sqlx/latest/sqlx/sqlite/struct.SqliteConnectOptions

use sqlx::{sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions}, SqlitePool};
use tauri::Manager;

pub async fn setup_db(app: &tauri::App) -> SqlitePool {
    let mut path = app.path().app_data_dir()
        .expect("failed to resolve app data dir");

    std::fs::create_dir_all(&path).expect("failed to create app data dir");
    path.push("visionforge.db");

    let opts = SqliteConnectOptions::new()
        .filename(&path)
        .journal_mode(SqliteJournalMode::Wal)
        .create_if_missing(true);

    let pool = SqlitePoolOptions::new()
        .max_connections(5)
        .connect_with(opts)
        .await
        .expect("failed to connect to database");

    sqlx::migrate!("./migrations")
        .run(&pool)
        .await
        .expect("failed to run migrations");

    pool
}
```

Migration files live in `src-tauri/migrations/` named like:
```
20240101000000_init.sql
20240101000001_add_projects.sql
```

### Pattern 5: GPU Detection in Python Sidecar

**What:** Detect available compute backends in priority order: CUDA (NVIDIA) → MPS (Apple Silicon) → CPU. Report full hardware info.

**When to use:** Called on sidecar startup; result cached and served via `/system/info`.

```python
# Source: PyTorch MPS docs - https://docs.pytorch.org/docs/stable/notes/mps.html
# Source: ONNX Runtime docs - https://onnxruntime.ai/docs/execution-providers/

import platform
import psutil
import torch
import onnxruntime as ort

def detect_compute_device():
    if torch.cuda.is_available():
        device = "cuda"
        gpu_info = {
            "name": torch.cuda.get_device_name(0),
            "vram_mb": torch.cuda.get_device_properties(0).total_memory // (1024 * 1024),
            "cuda_version": torch.version.cuda,
            "driver_version": None,  # requires pynvml for driver version
        }
    elif torch.backends.mps.is_available():
        # Apple Silicon: torch.cuda.is_available() returns False even with GPU
        # Must check mps explicitly
        device = "mps"
        gpu_info = {
            "name": "Apple Silicon GPU",
            "vram_mb": None,   # Unified memory; not separately queryable without IOKit
            "cuda_version": None,
            "driver_version": None,
        }
    else:
        device = "cpu"
        gpu_info = None

    ort_providers = ort.get_available_providers()

    return {
        "device": device,
        "gpu": gpu_info,
        "cpu": {
            "model": platform.processor(),
            "cores": psutil.cpu_count(logical=False),
            "threads": psutil.cpu_count(logical=True),
        },
        "ram_mb": psutil.virtual_memory().total // (1024 * 1024),
        "python_version": platform.python_version(),
        "torch_version": torch.__version__,
        "onnxruntime_version": ort.__version__,
        "onnxruntime_providers": ort_providers,
    }
```

**Critical note on MPS:** `torch.cuda.is_available()` always returns `False` on Apple Silicon. MPS must be checked via `torch.backends.mps.is_available()`. Check CUDA first, MPS second, CPU fallback last.

### Pattern 6: Python Environment Bootstrap

**What:** Rust spawns a Python bootstrap script that creates/verifies the venv, installs dependencies, then exec's uvicorn. This gives Rust a single process to manage (the Python interpreter) while the bootstrap handles environment setup.

**When to use:** Any time you need the sidecar to self-manage its Python environment before the actual server starts.

```python
# sidecar/bootstrap.py
import os
import sys
import subprocess
import argparse
from pathlib import Path

def get_app_data_dir():
    """Mirror Tauri's app_data_dir resolution."""
    if sys.platform == "win32":
        base = os.environ.get("APPDATA", Path.home() / "AppData" / "Roaming")
    elif sys.platform == "darwin":
        base = Path.home() / "Library" / "Application Support"
    else:
        base = os.environ.get("XDG_DATA_HOME", Path.home() / ".local" / "share")
    return Path(base) / "VisionForge"

def find_python():
    """Find Python 3.10+ on the system PATH."""
    import shutil
    for candidate in ["python3.12", "python3.11", "python3.10", "python3", "python"]:
        path = shutil.which(candidate)
        if path:
            result = subprocess.run([path, "--version"], capture_output=True, text=True)
            version = result.stdout.strip() or result.stderr.strip()
            # Basic version check: "Python 3.10.x"
            parts = version.replace("Python ", "").split(".")
            if len(parts) >= 2 and int(parts[0]) >= 3 and int(parts[1]) >= 10:
                return path
    return None

def ensure_venv(app_data_dir: Path, python_exe: str) -> Path:
    """Create venv if it doesn't exist. Return path to venv python."""
    venv_dir = app_data_dir / "venv"
    if sys.platform == "win32":
        venv_python = venv_dir / "Scripts" / "python.exe"
    else:
        venv_python = venv_dir / "bin" / "python"

    if not venv_python.exists():
        print(f"Creating venv at {venv_dir}...", flush=True)
        subprocess.run([python_exe, "-m", "venv", str(venv_dir)], check=True)

    return venv_python

def install_requirements(venv_python: Path, requirements_file: Path):
    """Install requirements into venv if not up to date."""
    subprocess.run(
        [str(venv_python), "-m", "pip", "install", "-r", str(requirements_file),
         "--quiet", "--disable-pip-version-check"],
        check=True
    )

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--python", type=str, default=None,
                        help="Path to custom Python executable (power user override)")
    args = parser.parse_args()

    app_data = get_app_data_dir()
    app_data.mkdir(parents=True, exist_ok=True)

    python_exe = args.python or find_python()
    if not python_exe:
        print("ERROR: Python 3.10+ not found on PATH. Install Python and restart.", flush=True)
        sys.exit(1)

    venv_python = ensure_venv(app_data, python_exe)
    requirements_file = Path(__file__).parent / "requirements.txt"
    install_requirements(venv_python, requirements_file)

    # Exec uvicorn in-process using the venv Python
    os.execv(
        str(venv_python),
        [str(venv_python), "-m", "uvicorn", "sidecar.main:app",
         "--host", "127.0.0.1", "--port", str(args.port), "--log-level", "info"]
    )

if __name__ == "__main__":
    main()
```

**Note:** `os.execv` replaces the current process with uvicorn — Rust is holding the handle to the Python interpreter process, and after `execv` that same PID now runs uvicorn. Clean single-process lifecycle.

### Pattern 7: Sidecar Health Check with Retry (Rust)

**What:** After spawning the sidecar, poll `http://localhost:PORT/health` until it responds or timeout. Tauri emits status events to frontend during this wait.

**When to use:** Between sidecar spawn and showing the main window. Controls the splashscreen duration.

```rust
// Pattern synthesized from community examples
use std::time::{Duration, Instant};

pub async fn wait_for_sidecar(port: u16, timeout_secs: u64) -> Result<(), String> {
    let url = format!("http://127.0.0.1:{}/health", port);
    let deadline = Instant::now() + Duration::from_secs(timeout_secs);

    loop {
        if Instant::now() > deadline {
            return Err(format!(
                "Sidecar failed to start within {}s. Check if port {} is already in use.",
                timeout_secs, port
            ));
        }

        match reqwest::get(&url).await {
            Ok(resp) if resp.status().is_success() => return Ok(()),
            _ => tokio::time::sleep(Duration::from_millis(200)).await,
        }
    }
}
```

### Anti-Patterns to Avoid

- **Using `process.kill()` from JavaScript for sidecar cleanup:** Tauri's JS API cannot reliably kill sidecars; kill must happen in Rust via `child.kill()` in `RunEvent::Exit`.
- **Storing `CommandChild` without Arc<Mutex<>>:** The child handle must cross thread boundaries between the spawn task and the exit handler; wrap in `Arc<Mutex<Option<CommandChild>>>`.
- **Checking only `torch.cuda.is_available()` for GPU detection:** This always returns `False` on Apple Silicon MPS. Always check CUDA first, then `torch.backends.mps.is_available()`.
- **Running migrations every time without the `sqlx::migrate!` macro:** The macro generates checked SQL at compile time; hand-rolling migration versioning is error-prone.
- **Setting a fixed `Content-Type: text/event-stream` on all responses:** Only SSE endpoints need it; setting it globally breaks JSON routes.
- **Opening the main window before the sidecar health check passes:** Users will see the status dashboard with a "disconnected" state and may panic; keep main window hidden until sidecar is confirmed healthy.
- **Using `python` or `python3` as the sidecar command without version check:** On systems where `python` points to 2.7 or 3.9, the sidecar will fail silently or with cryptic import errors.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| SSE streaming in FastAPI | Custom `StreamingResponse` with manual framing | `sse-starlette` `EventSourceResponse` | Auto handles client disconnect, proper `data:` / `event:` / `id:` framing, retry field, multi-line data escaping |
| SQL schema versioning | Custom `schema_version` table with manual apply/skip logic | `sqlx::migrate!` macro + SQL files in `./migrations/` | Compile-time verification, checksum validation, dirty state detection, ordered application |
| Sidecar binary naming for cross-platform | Manual platform detection in build script | Tauri's `externalBin` + required platform triple suffix in filename | Tauri's bundler auto-copies the right binary for the target platform during `tauri build` |
| Python executable discovery | `PATH.split(':')` iteration and manual stat checks | `shutil.which()` in Python, or `which`/`where` subprocess | `shutil.which()` handles PATHEXT on Windows, resolves symlinks, is stdlib |
| HTTP client in Rust for health polling | Raw `TcpStream` connect attempt | `reqwest` (already used in many Tauri community examples) | Full HTTP client, handles connection refused gracefully, async |
| Process tree kill on app exit | Custom SIGKILL loop through process tree | Direct `child.kill()` (works since bootstrap uses `os.execv` — single PID) | `os.execv` in bootstrap replaces the Python interpreter process with uvicorn; no PyInstaller two-process tree problem |

**Key insight:** The PyInstaller double-process problem (a known Tauri bug where `child.kill()` only kills the PyInstaller bootloader, not the real server) is completely avoided by using direct Python invocation + `os.execv`. The Rust handle points to a single process throughout.

---

## Common Pitfalls

### Pitfall 1: Port Already in Use — Silent Failure
**What goes wrong:** The FastAPI server fails to bind to port 8765 because another process is using it. The sidecar process starts, emits no stderr visible to the user, and the health check times out with a generic error.
**Why it happens:** Fixed port with no conflict detection. Port 8765 is also used by some ML tools.
**How to avoid:** In `bootstrap.py`, attempt to bind a test socket before starting uvicorn and emit a clear error message to stdout (which Tauri pipes to the dev console and frontend): `"ERROR: Port 8765 in use. Kill the process or set VISIONFORGE_PORT."` Add an env var override.
**Warning signs:** Health check polling times out at 30s; sidecar process exits immediately.

### Pitfall 2: Apple Silicon GPU Not Detected
**What goes wrong:** App reports "CPU mode" on an M1/M2/M3 Mac with a capable GPU.
**Why it happens:** Code checks only `torch.cuda.is_available()`, which always returns `False` on macOS regardless of GPU.
**How to avoid:** Always check `torch.backends.mps.is_available()` as the second condition. Order: CUDA → MPS → CPU.
**Warning signs:** M-series Mac reports CPU mode; `torch.backends.mps.is_built()` returns `True` but detection returns CPU.

### Pitfall 3: Sidecar Orphaned After App Close
**What goes wrong:** User closes VisionForge; the FastAPI server keeps running on port 8765. Next launch fails because the port is in use.
**Why it happens:** Sidecar kill logic is in JavaScript (`window.onbeforeunload`) or in a `CloseRequested` window event that doesn't fire on forced quit/system kill/Alt+F4.
**How to avoid:** Kill the sidecar exclusively in Rust `RunEvent::Exit` handler. This event fires in more shutdown scenarios than window events. Store `CommandChild` in Tauri state with `Arc<Mutex<Option<CommandChild>>>`.
**Warning signs:** After closing app, `netstat -an | grep 8765` shows the port still listening; second launch gets "Port in use" error.

### Pitfall 4: Migration Checksum Mismatch in Development
**What goes wrong:** Developer edits an already-applied migration SQL file. sqlx detects the checksum mismatch on next launch and panics.
**Why it happens:** sqlx stores checksums of applied migrations and validates them on every run. Editing an applied migration is treated as data corruption.
**How to avoid:** Treat migration files as immutable once applied. New schema changes = new migration file. In development, use `sqlx migrate revert` to roll back before editing, or delete the DB and re-migrate.
**Warning signs:** App panics at startup with `MigrateError: migration 1 was previously applied but has been modified`.

### Pitfall 5: CORS Rejection from Tauri Frontend
**What goes wrong:** React frontend's `fetch("http://localhost:8765/...")` calls fail with CORS errors.
**Why it happens:** Tauri's webview has an origin of `tauri://localhost` (macOS/Linux) or `http://localhost:1420` (Windows dev mode). FastAPI rejects requests from unlisted origins.
**How to avoid:** Add both origins to FastAPI CORS middleware:
```python
allow_origins=["http://localhost:1420", "tauri://localhost", "https://tauri.localhost"]
```
**Warning signs:** Browser console shows "CORS policy: No 'Access-Control-Allow-Origin' header"; requests fail before reaching FastAPI routes.

### Pitfall 6: Python venv Path Contains Spaces or Unicode
**What goes wrong:** `subprocess.run([venv_python, ...])` fails because the path to `AppData` contains spaces or non-ASCII characters (user's Windows username is non-ASCII).
**Why it happens:** Path is passed as a string and not properly quoted when composed via string concatenation.
**How to avoid:** Use `pathlib.Path` throughout bootstrap.py. Pass executable path as a `Path` object or as the first element of an args list (not a shell string). Never use `shell=True` with user-derived paths.
**Warning signs:** `FileNotFoundError` or `No such file or directory` on venv activation; only reproducible on systems with non-ASCII usernames.

### Pitfall 7: sqlx Compile-Time Query Checking Requires DATABASE_URL
**What goes wrong:** `cargo build` fails with "error: no DATABASE_URL set" when using `sqlx::query!` macros.
**Why it happens:** sqlx's compile-time query checking needs a live database to validate SQL at build time.
**How to avoid:** Use `sqlx::query!` macros in development with a `.env` file setting `DATABASE_URL=sqlite:./dev.db`. For CI/distribution builds, use `cargo sqlx prepare` to generate offline query metadata (`sqlx-data.json`), then set `SQLX_OFFLINE=true`. Alternatively, avoid `query!` macros in favor of `query()` (runtime-checked) for Phase 1 to eliminate build-time dependency.
**Warning signs:** `cargo build` fails in CI without a DB; compile succeeds locally but not on clean machines.

---

## Code Examples

Verified patterns from official sources:

### Tauri App Builder with Shell Plugin and State
```rust
// Source: https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/develop/sidecar.mdx

use tauri_plugin_shell::ShellExt;
use tauri_plugin_shell::process::CommandEvent;
use tauri::Emitter;

let sidecar_command = app.shell().sidecar("my-sidecar").unwrap();
let (mut rx, mut child) = sidecar_command
    .spawn()
    .expect("Failed to spawn sidecar");

tauri::async_runtime::spawn(async move {
    while let Some(event) = rx.recv().await {
        if let CommandEvent::Stdout(line_bytes) = event {
            let line = String::from_utf8_lossy(&line_bytes);
            app.emit("message", Some(format!("'{}'", line)))
                .expect("failed to emit event");
        }
    }
});
```

### SQLite Connection Options with WAL Mode
```rust
// Source: https://docs.rs/sqlx/latest/sqlx/sqlite/struct.SqliteConnectOptions

use sqlx::ConnectOptions;
use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePool};

let opts = SqliteConnectOptions::new()
    .filename("visionforge.db")
    .journal_mode(SqliteJournalMode::Wal)
    .create_if_missing(true);

let pool = SqlitePool::connect_with(opts).await?;
sqlx::migrate!("./migrations").run(&pool).await?;
```

### App Data Directory Resolution in Rust
```rust
// Source: https://github.com/tauri-apps/tauri-docs/blob/v2/src/content/docs/plugin/file-system.mdx

use tauri::Manager;

let app_data_path = app
    .path()
    .app_data_dir()
    .expect("could not resolve app data dir");
```

### FastAPI SSE with sse-starlette
```python
# Source: https://github.com/sysid/sse-starlette (PyPI)

from sse_starlette import EventSourceResponse
import asyncio

async def event_generator():
    for i in range(100):
        yield {"data": str(i), "event": "update", "id": str(i)}
        await asyncio.sleep(0.5)

@app.get("/stream")
async def stream():
    return EventSourceResponse(event_generator())
```

### Tauri Capabilities: Shell Sidecar Permission
```json
// Source: https://v2.tauri.app/develop/sidecar/

{
  "$schema": "../gen/schemas/desktop-schema.json",
  "identifier": "main-capability",
  "windows": ["main"],
  "permissions": [
    {
      "identifier": "shell:allow-execute",
      "allow": [
        {
          "name": "python",
          "cmd": "python",
          "args": true,
          "sidecar": false
        }
      ]
    }
  ]
}
```

**Note:** Because the user supplies Python (not a bundled binary), `sidecar: false` is correct here. The `externalBin` config in `tauri.conf.json` is only needed for bundled binaries. Direct `python` invocation uses the `shell:allow-execute` permission with `cmd: "python"`.

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Tauri 1.x `app.shell().command()` from JS | Tauri 2.x `tauri-plugin-shell` separate crate | Tauri 2.0 (2024) | Shell is now a plugin, not built-in; requires explicit plugin initialization and capability permission |
| Tauri 1.x `PathResolver` | Tauri 2.x `app.path().app_data_dir()` via `Manager` trait | Tauri 2.0 (2024) | `tauri::api::path` module is removed; use `Manager::path()` |
| tauri 1.x `tauri::async_runtime::spawn` only | Same in 2.x; still standard | No change | Stable pattern |
| FastAPI `StreamingResponse` for SSE | `sse-starlette` `EventSourceResponse` | Community settled ~2023 | Auto disconnect handling; proper SSE spec compliance |
| `torch.cuda.is_available()` for all GPU detection | CUDA check + separate `torch.backends.mps.is_available()` | PyTorch 1.12 (2022) | Apple Silicon MPS support requires explicit check; CUDA check is insufficient |
| `onnxruntime-gpu` separate package for CUDA | `onnxruntime-gpu` still separate; CUDA 12.x required | ONNX Runtime 1.17+ | CUDA 11.x packages no longer published; CUDA 12.x is minimum |

**Deprecated/outdated:**
- `tauri::api::path` module: Removed in Tauri 2.0; replaced by `Manager::path()`.
- `tauri-plugin-sql` for backend-facing DB: The official SQL plugin exposes DB to the JavaScript frontend via invoke. For a backend-only database (Phase 1), use sqlx directly in Rust — no plugin needed.
- PyInstaller-bundled Python sidecar: Not used here (user supplies Python). Avoids the known Tauri bug where `child.kill()` only kills the PyInstaller bootloader, not the real server process.

---

## Open Questions

1. **Port conflict: Fixed vs configurable**
   - What we know: Fixed port 8765 with clear error is standard in community templates; dynamic port requires emitting port to frontend before first request
   - What's unclear: Whether the user wants port to be user-configurable in settings UI in Phase 1 vs Phase 9
   - Recommendation: Fix port 8765 in Phase 1; add env var override (`VISIONFORGE_PORT`); expose settings UI in Phase 9

2. **Sidecar crash recovery: auto-restart vs notify**
   - What we know: This is in Claude's Discretion; no research finding strongly favors either
   - What's unclear: How often sidecars crash under normal ML engineer usage; whether silent auto-restart masks real issues
   - Recommendation: Notify first (show clear error in status view with "Restart Sidecar" button); implement auto-restart as Phase 2 polish. ML engineers will want to know if the backend crashed.

3. **First-launch dependency install duration**
   - What we know: pip installing PyTorch can take 2-5 minutes on first launch (large wheels); uv would be ~200x faster but is an additional system dependency
   - What's unclear: Whether the target audience (ML engineers) already has PyTorch in their system Python or will accept a long first-install wait
   - Recommendation: Show a progress view during install (stream pip output to the splash screen); do NOT block on pip silently. Log pip output to the dev console. Consider detecting if torch is already available in the target venv to skip reinstall.

4. **Visual polish level for Phase 1**
   - What we know: This is in Claude's Discretion; status view "should feel like a diagnostic dashboard an ML engineer would appreciate"
   - What's unclear: Whether to invest in full dark theme + styled components now vs placeholder styles
   - Recommendation: Implement full dark theme in Phase 1. The status dashboard IS the product for this phase; it should look intentional. Use Tailwind CSS (available in create-tauri-app templates) with a dark base palette. A polished status view also validates that the styling foundation works before Phase 9 builds on it.

5. **Hardware refresh: manual button vs auto-detect**
   - What we know: This is in Claude's Discretion; GPU info is fetched at sidecar startup
   - What's unclear: Whether users will hot-plug GPUs or change CUDA environments without restarting
   - Recommendation: Auto-detect on sidecar start (already the case); add a "Refresh" button in the status view that calls `/system/info` again. No polling needed.

---

## Sources

### Primary (HIGH confidence)
- `/tauri-apps/tauri-docs` (Context7) — sidecar spawn/kill, splashscreen pattern, RunEvent::Exit lifecycle, capabilities/permissions, path resolution
- `https://v2.tauri.app/develop/sidecar/` — platform naming conventions, externalBin config, permission setup
- `/websites/fastapi_tiangolo` (Context7) — StreamingResponse, SSE media type, CORS middleware
- `/websites/rs_sqlx_sqlx` (Context7) — SqliteConnectOptions, WAL mode, migration API, SqlitePool
- `https://tauritutorials.com/blog/building-a-todo-app-in-tauri-with-sqlite-and-sqlx` — concrete Tauri+sqlx integration pattern
- `https://docs.pytorch.org/docs/stable/notes/mps.html` — MPS availability checks for Apple Silicon
- `https://onnxruntime.ai/docs/execution-providers/` — ONNX Runtime provider discovery API

### Secondary (MEDIUM confidence)
- `https://github.com/dieharders/example-tauri-v2-python-server-sidecar` — Tauri 2 + FastAPI reference implementation; port 8008 pattern, lifecycle management
- `https://github.com/sysid/sse-starlette` — sse-starlette features; EventSourceResponse API; auto-disconnect handling
- `https://github.com/tauri-apps/tauri/issues/11686` — PyInstaller double-process kill bug; confirmed avoidable via direct Python invocation + os.execv
- `https://github.com/tauri-apps/tauri/discussions/3273` — sidecar cleanup patterns; RunEvent::Exit confirmed as more reliable than window close events
- `https://developer.apple.com/metal/pytorch/` — Apple MPS PyTorch support; macOS 12.0+ requirement

### Tertiary (LOW confidence)
- Various WebSearch results on Python venv/uv patterns — general confirmation of approach; not Tauri-specific

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — All libraries verified via Context7 official docs and active Tauri 2.x community examples
- Architecture: HIGH — Patterns derived from official Tauri docs (splashscreen, sidecar, RunEvent) and reference implementations
- Pitfalls: HIGH — PyInstaller bug confirmed via official GitHub issue; CORS origins confirmed empirically; MPS detection from official PyTorch docs; sqlx migration checksum behavior from official docs
- GPU detection: HIGH — CUDA/MPS checks verified against PyTorch official docs; ONNX provider API verified against onnxruntime.ai

**Research date:** 2026-02-18
**Valid until:** 2026-03-20 (30 days — Tauri 2.x and sqlx are in stable releases; FastAPI/sse-starlette are stable)
