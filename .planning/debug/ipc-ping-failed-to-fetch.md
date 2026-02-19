---
status: diagnosed
trigger: "Investigate why the IPC Ping Test card shows 'Failed to fetch' error when clicking the ping button."
created: 2026-02-18T00:00:00Z
updated: 2026-02-18T00:00:00Z
---

## Current Focus

hypothesis: Tauri 2.x WebView blocks outbound fetch() to http://127.0.0.1:8765 — no http plugin registered and no `allow-fetch` capability in default.json
test: Cross-referenced capabilities/default.json (no http permissions), Cargo.toml (no tauri-plugin-http), and lib.rs (plugin not initialized)
expecting: This is the confirmed root cause — EventSource bypasses this block because it is a browser-native API handled differently by WebKit/WebView2, not routed through Tauri's plugin intercept layer
next_action: DIAGNOSED — return structured result

## Symptoms

expected: Clicking "Send Ping" in IpcPingCard fetches http://127.0.0.1:8765/system/ping and shows round-trip time
actual: Error displayed: "Failed to fetch"
errors: TypeError: Failed to fetch
reproduction: Click "Send Ping" button in IPC Ping Test card while sidecar is running
started: Always (never worked)

## Eliminated

- hypothesis: CORS misconfiguration on sidecar
  evidence: sidecar/main.py has CORSMiddleware with allow_origins including "http://localhost:1420" and "tauri://localhost". The /system/ping endpoint exists in system.py and is mounted at /system/ping. CORS is correct. Eliminated.
  timestamp: 2026-02-18T00:00:00Z

- hypothesis: Wrong URL or missing endpoint
  evidence: SIDECAR_URL = "http://127.0.0.1:8765" in sidecar.ts; endpoint is @router.get("/ping") with prefix "/system" = /system/ping. URL is correct. Eliminated.
  timestamp: 2026-02-18T00:00:00Z

- hypothesis: CSP blocking the fetch
  evidence: tauri.conf.json has "csp": null — CSP is disabled entirely. Eliminated.
  timestamp: 2026-02-18T00:00:00Z

## Evidence

- timestamp: 2026-02-18T00:00:00Z
  checked: src-tauri/capabilities/default.json
  found: Permissions list includes core:default, shell:allow-execute, shell:allow-open, process:default. No "http:*" permission. No "allow-fetch" permission.
  implication: Tauri 2.x requires explicit http plugin permissions for fetch() calls from the webview.

- timestamp: 2026-02-18T00:00:00Z
  checked: src-tauri/Cargo.toml
  found: Dependencies include tauri-plugin-shell and tauri-plugin-process. tauri-plugin-http is NOT listed.
  implication: The HTTP plugin is not installed, so there is no Rust-side handler to proxy fetch requests and no capability to grant.

- timestamp: 2026-02-18T00:00:00Z
  checked: src-tauri/src/lib.rs
  found: Builder uses .plugin(tauri_plugin_shell::init()) and .plugin(tauri_plugin_process::init()). No http plugin init call.
  implication: Even if the crate were added, it is not registered with the Tauri runtime.

- timestamp: 2026-02-18T00:00:00Z
  checked: src/hooks/useSidecarHealth.ts
  found: SSE uses `new EventSource(...)` — a browser-native Web API not intercepted by Tauri's plugin system. It goes through the OS WebView directly.
  implication: Explains why SSE works (browser-native bypass) but fetch() fails (Tauri intercepts and rejects — no http plugin to handle it).

- timestamp: 2026-02-18T00:00:00Z
  checked: sidecar/main.py and sidecar/routers/system.py
  found: CORS is fully configured. /system/ping endpoint is defined and returns {"pong": True, "timestamp": time.time()}.
  implication: Server-side is correct. Problem is entirely client-side in Tauri's security layer.

## Resolution

root_cause: |
  Tauri 2.x intercepts fetch() calls from the webview and routes them through its plugin security layer.
  Without tauri-plugin-http installed, registered, and granted in capabilities, all outbound fetch()
  calls fail with "Failed to fetch". EventSource bypasses this because it is a native browser API
  that Tauri does not intercept (handled by the underlying WebView2/WebKit directly).

fix: |
  Three changes required:
  1. Add tauri-plugin-http to Cargo.toml
  2. Register the plugin in lib.rs with .plugin(tauri_plugin_http::init())
  3. Add http:default + http:allow-fetch permission (with the 127.0.0.1:8765 URL allowed) to capabilities/default.json

  Alternative (no plugin required): Use Tauri's invoke() IPC to proxy the ping through a Rust command
  instead of raw fetch(). The sidecarGet() helper in sidecar.ts would call invoke("ping_sidecar")
  which then does the HTTP call in Rust using reqwest (already a dependency).

verification: Not yet applied
files_changed: []
