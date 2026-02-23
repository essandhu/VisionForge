---
status: diagnosed
trigger: "Investigate why the Python sidecar appears to disconnect during HuggingFace dataset downloads"
created: 2026-02-23T00:00:00Z
updated: 2026-02-23T00:01:00Z
symptoms_prefilled: true
goal: find_root_cause_only
---

## Current Focus

hypothesis: CONFIRMED - Multiple blocking calls on the async event loop plus SSE stream starvation
test: Code analysis complete
expecting: N/A
next_action: Return diagnosis

## Symptoms

expected: SSE progress streaming works throughout HF dataset download; sidecar remains responsive
actual: Sidecar appears to disconnect during HF dataset downloads
errors: Unknown - investigating
reproduction: Start a HuggingFace dataset download via the UI
started: Unknown

## Eliminated

- hypothesis: Download runs synchronously in the async endpoint handler
  evidence: Download correctly uses threading.Thread in _run_dataset_download (hub_datasets.py line 376)
  timestamp: 2026-02-23T00:00:30Z

- hypothesis: Tauri sidecar has a connection timeout
  evidence: sidecar.rs has no request-level timeout; only startup timeout (120s) and shutdown timeout (2s/5s)
  timestamp: 2026-02-23T00:00:40Z

## Evidence

- timestamp: 2026-02-23T00:00:10Z
  checked: hub_datasets.py download endpoint architecture
  found: Download correctly uses threading.Thread (line 376) with asyncio.Queue for progress. The download itself does NOT block the event loop.
  implication: The download architecture is sound for the actual load_dataset call.

- timestamp: 2026-02-23T00:00:15Z
  checked: hub_datasets.py get_dataset_info endpoint (line 278-360)
  found: "async def get_dataset_info" calls hf_datasets.get_dataset_config_names() and hf_datasets.load_dataset_builder() DIRECTLY in the async handler. These are synchronous HTTP calls to HuggingFace Hub that block the event loop.
  implication: CRITICAL - While not the download endpoint itself, the info endpoint is called right before download starts and blocks the event loop during its execution.

- timestamp: 2026-02-23T00:00:20Z
  checked: hub_datasets.py search endpoint (line 215-275)
  found: "async def search_datasets" calls HfApi().list_datasets() directly in the async handler. This is a synchronous HTTP call that blocks the event loop.
  implication: Any search while a download is in progress (or vice versa) will block the event loop.

- timestamp: 2026-02-23T00:00:25Z
  checked: datasets.py inspect_dataset endpoint (line 71-100)
  found: "async def inspect_dataset_endpoint" calls inspect_dataset() directly. For HuggingFace datasets, this calls parse_huggingface() which loads Arrow files, iterates up to 10000 samples (dataset_inspector.py line 530). This is CPU-intensive synchronous work directly in the async handler.
  implication: After download completes, onDownloadComplete triggers inspect which blocks the entire event loop.

- timestamp: 2026-02-23T00:00:30Z
  checked: SSE stream architecture (hub_datasets.py line 386-428, useDownloadProgress.ts)
  found: The SSE stream uses asyncio.Queue.get() with 300s timeout. The download thread puts only 3 events total: "downloading" (0%), "processing" (90%), "complete" (100%). There are NO intermediate progress events during the actual download.
  implication: CRITICAL - The SSE stream sits idle for the entire duration of the download (which could be minutes/hours). EventSource on the frontend has auto-reconnect behavior. After a long period of no events, the browser or an intermediary may close the connection. The retry logic in useDownloadProgress.ts (line 177-188) gives up after 3 consecutive connection errors.

- timestamp: 2026-02-23T00:00:35Z
  checked: Bootstrap/uvicorn configuration (bootstrap.py line 247-261)
  found: uvicorn runs with default settings: single worker, no explicit thread pool configuration. Default thread pool for sync endpoints is ~40 threads, but ALL endpoints here are async def.
  implication: Since all endpoints use "async def", they run on the main asyncio event loop thread. Any synchronous/blocking call within them directly blocks the event loop, preventing ALL other request handling including SSE keepalives.

- timestamp: 2026-02-23T00:00:45Z
  checked: Frontend EventSource retry behavior (useDownloadProgress.ts lines 144-188)
  found: onerror handler increments retryCount on each connection error. After 3 consecutive failures, it sets status to 'error' and closes. There is no retryCount reset on successful events, so any 3 transient failures kill the stream permanently.
  implication: Combined with the SSE stream having long periods of silence, connection drops are likely and non-recoverable.

## Resolution

root_cause: |
  COMPOUND ROOT CAUSE with 3 interacting issues:

  1. SSE STREAM STARVATION (PRIMARY):
     hub_datasets.py _run_dataset_download() sends only 3 events total during the entire
     download: "downloading" at 0%, "processing" at 90%, and "complete" at 100%.
     There are NO intermediate progress/heartbeat events. The HF load_dataset() call can
     take minutes to hours. During this silent period, the SSE connection goes idle.
     EventSource and/or browser network stack can timeout idle connections (typically 45-120s).
     When the connection drops, the frontend's useDownloadProgress.ts retries up to 3 times
     (lines 177-188), but each retry hits the same idle stream, exhausting retries quickly.

  2. BLOCKING ASYNC HANDLERS (CONTRIBUTING):
     Multiple "async def" endpoints make synchronous blocking calls directly on the event loop:
     - hub_datasets.py:293 - get_dataset_config_names() (sync HTTP to HF Hub)
     - hub_datasets.py:303 - load_dataset_builder() (sync HTTP to HF Hub)
     - hub_datasets.py:239 - HfApi().list_datasets() (sync HTTP to HF Hub)
     - datasets.py:85 - inspect_dataset() (CPU-intensive file parsing, up to 10K samples)
     Since uvicorn runs single-worker with async def handlers, these blocking calls freeze
     the ENTIRE event loop, preventing SSE event delivery and health check responses.
     If any of these are called while the download SSE is active, the stream stalls.

  3. NON-RESILIENT RETRY LOGIC (CONTRIBUTING):
     useDownloadProgress.ts onerror (line 177-188) uses a monotonically increasing retryCount
     that is never reset on successful event receipt. Three transient connection blips
     (which are expected during a long download) permanently kill the progress stream.

fix:
verification:
files_changed: []
