use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_shell::ShellExt;
use tauri_plugin_shell::process::{CommandChild, CommandEvent};

/// Managed state holding the live sidecar child process.
/// Wrapped in Arc<Mutex<Option<>>> so it can be shared across
/// the setup hook and RunEvent::Exit handler.
pub struct SidecarState(pub Arc<Mutex<Option<CommandChild>>>);

/// Spawn the Python sidecar process.
///
/// Uses an absolute path to `sidecar/bootstrap.py` resolved at compile
/// time from `CARGO_MANIFEST_DIR`, so the script is found regardless of
/// the process's working directory.
/// We try `python` first; if that fails we retry with `python3`.
///
/// The spawned stdout/stderr streams are forwarded as Tauri events:
///   - `sidecar-stdout` — one event per stdout line
///   - `sidecar-stderr` — one event per stderr line
///   - `sidecar-terminated` — emitted when the process exits, with exit code
pub fn spawn_sidecar(app: &AppHandle) -> Result<(), String> {
    let port_str = std::env::var("VISIONFORGE_PORT").unwrap_or_else(|_| "8765".to_string());

    // Try `python` first, then `python3` as fallback
    let (receiver, child) = try_spawn_python(app, &port_str)?;

    // Store the CommandChild in managed state
    let state = app.state::<SidecarState>();
    {
        let mut lock = state.0.lock().map_err(|e| format!("Mutex poisoned: {e}"))?;
        *lock = Some(child);
    }

    // Forward stdout/stderr/termination as Tauri events
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut rx = receiver;
        while let Some(event) = rx.recv().await {
            match event {
                CommandEvent::Stdout(bytes) => {
                    let line = String::from_utf8_lossy(&bytes).into_owned();
                    let _ = handle.emit("sidecar-stdout", line);
                }
                CommandEvent::Stderr(bytes) => {
                    let line = String::from_utf8_lossy(&bytes).into_owned();
                    let _ = handle.emit("sidecar-stderr", line);
                }
                CommandEvent::Terminated(payload) => {
                    let code = payload.code.unwrap_or(-1);
                    println!("[sidecar] Process terminated with exit code: {code}");
                    let _ = handle.emit("sidecar-terminated", code);
                }
                _ => {}
            }
        }
    });

    Ok(())
}

/// Resolve the absolute path to `sidecar/bootstrap.py`.
///
/// CARGO_MANIFEST_DIR is set at compile time to `src-tauri/`.
/// The sidecar lives at `../sidecar/bootstrap.py` relative to it.
fn sidecar_script_path() -> PathBuf {
    let manifest_dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR"));
    manifest_dir
        .parent()
        .expect("CARGO_MANIFEST_DIR has no parent")
        .join("sidecar")
        .join("bootstrap.py")
}

/// Attempt to spawn the sidecar with `python`, falling back to `python3`.
fn try_spawn_python(
    app: &AppHandle,
    port_str: &str,
) -> Result<
    (
        tokio::sync::mpsc::Receiver<CommandEvent>,
        CommandChild,
    ),
    String,
> {
    let script = sidecar_script_path();
    let script_str = script.to_string_lossy().to_string();

    // Try `python` first
    let result = app
        .shell()
        .command("python")
        .args([script_str.as_str(), "--port", port_str])
        .spawn();

    match result {
        Ok(pair) => Ok(pair),
        Err(_) => {
            // Fallback: `python3`
            app.shell()
                .command("python3")
                .args([script_str.as_str(), "--port", port_str])
                .spawn()
                .map_err(|e| {
                    format!(
                        "Failed to spawn Python sidecar. \
                         Tried `python` and `python3`. Error: {e}. \
                         Script path: {script_str}. \
                         Ensure Python 3.10+ is installed and on your PATH."
                    )
                })
        }
    }
}

/// Poll `http://127.0.0.1:{port}/health` until it returns HTTP 200
/// or the timeout elapses.
///
/// Uses 500 ms intervals.  `timeout_secs` defaults to 120 so that a
/// first launch (which runs `pip install`) has time to complete.
pub async fn wait_for_sidecar(port: u16, timeout_secs: u64) -> Result<(), String> {
    let url = format!("http://127.0.0.1:{port}/health");
    let deadline = std::time::Instant::now()
        + std::time::Duration::from_secs(timeout_secs);

    loop {
        match reqwest::get(&url).await {
            Ok(resp) if resp.status().is_success() => return Ok(()),
            _ => {}
        }

        if std::time::Instant::now() >= deadline {
            return Err(format!(
                "Sidecar failed to start within {timeout_secs}s. \
                 Check the developer console (Ctrl+Shift+D) for errors. \
                 Common causes: port {port} in use, Python not found, pip install failed."
            ));
        }

        tokio::time::sleep(std::time::Duration::from_millis(500)).await;
    }
}

/// Shut down the sidecar process cleanly.
/// Called from `RunEvent::Exit` to prevent orphaned Python processes.
///
/// Sends `POST /shutdown` first so uvicorn exits gracefully (important on
/// Windows where TerminateProcess does not propagate to child processes),
/// then kills the child handle as backup.
pub fn kill_sidecar(state: &Arc<Mutex<Option<CommandChild>>>) {
    let port: u16 = std::env::var("VISIONFORGE_PORT")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(8765);

    // Graceful shutdown — best-effort, blocking HTTP call
    let _ = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(2))
        .build()
        .and_then(|c| c.post(format!("http://127.0.0.1:{port}/shutdown")).send());

    // Kill the child handle as backup
    let mut lock = match state.lock() {
        Ok(g) => g,
        Err(e) => {
            eprintln!("[sidecar] Mutex poisoned during kill: {e}");
            return;
        }
    };
    if let Some(child) = lock.take() {
        match child.kill() {
            Ok(()) => println!("[sidecar] Process killed successfully."),
            Err(e) => eprintln!("[sidecar] Failed to kill process: {e}"),
        }
    }
}

// ─── Tauri commands ───────────────────────────────────────────────────────────

/// Returns `"running"` when a live CommandChild is held in state,
/// `"stopped"` otherwise.
#[tauri::command]
pub async fn get_sidecar_status(
    state: tauri::State<'_, SidecarState>,
) -> Result<String, String> {
    let lock = state
        .0
        .lock()
        .map_err(|e| format!("Mutex poisoned: {e}"))?;
    Ok(if lock.is_some() {
        "running".to_string()
    } else {
        "stopped".to_string()
    })
}

/// Kill the existing sidecar (if any), spawn a fresh one, and wait
/// for it to become healthy.
///
/// Uses a graceful shutdown endpoint first (POST /shutdown) so that
/// uvicorn exits cleanly on Windows — TerminateProcess on the bootstrap
/// PID does not propagate to the uvicorn child process.
#[tauri::command]
pub async fn restart_sidecar(
    app: tauri::AppHandle,
    state: tauri::State<'_, SidecarState>,
) -> Result<(), String> {
    let port: u16 = std::env::var("VISIONFORGE_PORT")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(8765);

    // 1. Graceful shutdown — ask the sidecar to exit cleanly
    let _ = reqwest::Client::new()
        .post(format!("http://127.0.0.1:{port}/shutdown"))
        .send()
        .await;

    // 2. Kill the child handle as backup (covers cases where /shutdown fails)
    {
        let mut lock = state
            .0
            .lock()
            .map_err(|e| format!("Mutex poisoned: {e}"))?;
        if let Some(child) = lock.take() {
            let _ = child.kill();
        }
    }

    // 3. Wait for the port to be released (up to 5 seconds)
    let port_deadline = std::time::Instant::now()
        + std::time::Duration::from_secs(5);
    loop {
        match std::net::TcpStream::connect(format!("127.0.0.1:{port}")) {
            Err(_) => break, // Port is free
            Ok(_) => {
                if std::time::Instant::now() >= port_deadline {
                    return Err(format!(
                        "Port {port} still in use after 5s — an orphaned process may be holding it. \
                         Check Task Manager for stray Python processes."
                    ));
                }
                tokio::time::sleep(std::time::Duration::from_millis(250)).await;
            }
        }
    }

    // 4. Spawn fresh
    spawn_sidecar(&app)?;

    // 5. Wait for readiness
    wait_for_sidecar(port, 120).await
}
