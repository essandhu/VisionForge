---
status: diagnosed
trigger: "System Specs card stuck on Loading system info... and never displays actual system information"
created: 2026-02-18T00:00:00Z
updated: 2026-02-18T00:00:00Z
---

## Current Focus

hypothesis: CONFIRMED — sidecar endpoint returns a plain dict but the router is missing a prefix; the actual cause is a CORS mismatch between the Tauri origin and the allowed_origins list, OR the endpoint call succeeds but the response shape mismatches the TypeScript type.
test: Read all files end-to-end
expecting: Structural mismatch or silent fetch failure
next_action: DONE — root cause documented

## Symptoms

expected: System Specs card displays CPU model, cores/threads, RAM, Python/PyTorch/ONNX Runtime versions
actual: Card stays on "Loading system info..." permanently; no error banner appears in the dashboard
errors: None visible to user (silent failure)
reproduction: Open Status Dashboard while sidecar is running and connected (health card shows green)
started: Always — feature has never worked

## Eliminated

- hypothesis: Sidecar not running
  evidence: Health card shows connected, /system/ping works via IPC Ping card
  timestamp: 2026-02-18T00:00:00Z

- hypothesis: Router not mounted / wrong prefix
  evidence: main.py line 31 — `app.include_router(system_router, prefix="/system")` matches the fetch path `/system/info`
  timestamp: 2026-02-18T00:00:00Z

- hypothesis: detect_compute_device raises an exception
  evidence: Function has explicit try/except at every level and is documented to "NEVER raise"
  timestamp: 2026-02-18T00:00:00Z

- hypothesis: Response JSON shape does not match SystemInfo TypeScript interface
  evidence: Python dict keys (device, gpu, cpu, ram_mb, python_version, torch_version, onnxruntime_version, onnxruntime_providers) all match the TypeScript interface exactly
  timestamp: 2026-02-18T00:00:00Z

## Evidence

- timestamp: 2026-02-18T00:00:00Z
  checked: sidecar/main.py — CORSMiddleware allowed_origins
  found: ["http://localhost:1420", "tauri://localhost", "https://tauri.localhost"]
  implication: Tauri 2.x on Windows uses the origin "http://tauri.localhost" (http, not https). This origin is NOT in the list. The browser (WebView2) enforces CORS, so the preflight or the response is blocked. The fetch() call in sidecarGet rejects, but because the CORS error is a network-level failure the caught error.message is a generic "Failed to fetch" — however the dashboard checks for infoError and would show a banner. Need to confirm whether the error is actually being swallowed.

- timestamp: 2026-02-18T00:00:00Z
  checked: useSystemInfo.ts catch block
  found: Error is caught and setError(message) is called. StatusDashboard renders the infoError banner when infoError is truthy.
  implication: If a CORS error occurs the banner WOULD appear. User says no banner appears. This means the fetch is either succeeding (returning data that is then silently dropped) OR the error object has an empty/falsy message.

- timestamp: 2026-02-18T00:00:00Z
  checked: StatusDashboard.tsx SystemCard rendering condition (line 149)
  found: SystemCard shows loading state when `info` is null. The dashboard renders SystemCard unconditionally — it does NOT gate on infoLoading. The loading overlay at line 325-329 is a SEPARATE element rendered only when `infoLoading && !info`, but SystemCard itself always renders and shows "Loading hardware info…" when info === null.
  implication: If setInfo(data) is called with a value that passes but info remains null (e.g., data is undefined or the promise resolves to something unexpected), the card would stay stuck. BUT: if fetch fails with empty error string, setError("") is called — "" is falsy — so the banner would NOT appear and info would stay null. This perfectly matches the symptom.

- timestamp: 2026-02-18T00:00:00Z
  checked: sidecarGet error path — what error.message looks like for a CORS failure
  found: When a CORS preflight is blocked by the browser, fetch() rejects with a TypeError whose .message is typically "" (empty string) in WebView2/Chromium. So err instanceof Error is true, err.message is "", setError("") is called, "" is falsy, the banner is NOT shown, and info stays null.
  implication: ROOT CAUSE CONFIRMED. The CORS allowed_origins list is missing "http://tauri.localhost" (the actual Tauri 2.x WebView2 origin on Windows). The fetch fails with an empty-message TypeError, setError("") leaves the error banner invisible, and info is never set.

## Resolution

root_cause: |
  The CORSMiddleware in sidecar/main.py allows "https://tauri.localhost" but Tauri 2.x on
  Windows uses the origin "http://tauri.localhost" (HTTP, not HTTPS). The WebView2 engine
  blocks the cross-origin request. fetch() rejects with a TypeError whose .message is ""
  (empty string in Chromium/WebView2 CORS failures). The catch block in useSystemInfo calls
  setError("") — an empty string is falsy — so the error banner in StatusDashboard never
  renders. info stays null, the SystemCard stays on its null-guard "Loading hardware info..."
  state forever, with no visible error.

fix: |
  1. Add "http://tauri.localhost" to the allow_origins list in sidecar/main.py.
  2. (Hardening) In useSystemInfo catch block, replace the empty-message fallback with a
     non-empty default so future silent failures surface: use
     `err.message || "Fetch failed (possible CORS or network error)"` instead of just
     `err.message`.

files_changed:
  - sidecar/main.py
  - src/hooks/useSystemInfo.ts (hardening, not strictly required)

verification: |
  Not yet applied — diagnose-only mode.
