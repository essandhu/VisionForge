---
status: resolved
trigger: "HuggingFace dataset download stays at 0% progress then fails with connection lost"
created: 2026-02-19T00:00:00Z
updated: 2026-02-19T00:02:00Z
---

## Current Focus

hypothesis: CONFIRMED - Multiple root causes found. Primary: EventSource CORS blocked. Secondary: SSE error event name collision.
test: Code trace through full POST download -> SSE stream flow
expecting: N/A - root causes confirmed via code analysis
next_action: Fixes applied and verified (TypeScript compiles clean). Ready for runtime testing.

## Symptoms

expected: After clicking Download, progress bar should advance from 0% to 100% as dataset downloads
actual: Progress bar and percentage remain locked at 0%. Eventually fails with "connection lost"
errors: "connection lost"
reproduction: Select a dataset and split in HF Datasets search modal, click Download
started: Unknown - may have never worked correctly

## Eliminated

- hypothesis: Wrong SSE stream URL pattern (streamUrlBuilder misconfigured)
  evidence: streamUrlBuilder in HubDatasetSearchModal.tsx correctly builds `/hub/datasets/download/${jobId}/stream` which matches the backend route `@router.get("/download/{job_id}/stream")` on the hub_datasets router (prefix="/hub/datasets"). URL is correct.
  timestamp: 2026-02-19T00:00:30Z

- hypothesis: asyncio.Queue pattern doesn't work cross-thread
  evidence: The pattern of passing `loop` and using `asyncio.run_coroutine_threadsafe(queue.put(...), loop)` is the correct way to push from a thread to an asyncio queue. The same pattern works in the model hub.py download (which is a proven working endpoint). Pattern is correct.
  timestamp: 2026-02-19T00:00:35Z

- hypothesis: datasets library import error crashes the thread silently
  evidence: The import is inside a try/except that catches ALL exceptions and posts an error event to the queue. Even if `import datasets` fails, an error event would be sent. However, this would only matter if the SSE connection was working in the first place — the real issue is upstream (CORS blocks the EventSource before any events arrive).
  timestamp: 2026-02-19T00:00:40Z

## Evidence

- timestamp: 2026-02-19T00:00:20Z
  checked: CORS middleware configuration in sidecar/main.py
  found: |
    CORS allow_origins only includes: "http://localhost:1420", "tauri://localhost", "https://tauri.localhost", "http://tauri.localhost".
    The sidecar runs on http://127.0.0.1:8765. The frontend connects from a Tauri webview.
    EventSource (SSE) is subject to CORS — the browser sends an Origin header and if the server
    doesn't respond with matching Access-Control-Allow-Origin, the connection is refused.

    CRITICAL: The EventSource constructor does NOT support custom headers or `mode: 'no-cors'`.
    Unlike fetch() (which sidecarFetch uses and can have CORS handled differently), EventSource
    is entirely at the mercy of the server's CORS headers.

    If the Tauri webview sends Origin: http://localhost:1420, CORS passes. But if it sends
    Origin: http://127.0.0.1:8765 or some other origin, it would fail. However, Tauri webviews
    typically send one of the configured origins.
  implication: CORS *may* be an issue depending on the exact Tauri webview origin — needs runtime verification. But there's a more definitive bug found below.

- timestamp: 2026-02-19T00:00:25Z
  checked: EventSource error handling in useDownloadProgress.ts (lines 145-173)
  found: |
    CRITICAL BUG — EventSource 'error' event name collision.

    The code registers TWO error handlers on the EventSource:

    1. Line 145: `es.addEventListener('error', (event: MessageEvent) => { ... })`
       — This is meant to handle SSE messages with event type "error" (sent by the server
       via `yield {"event": "error", "data": ...}`).

    2. Line 165: `es.onerror = () => { ... }`
       — This is meant to handle EventSource connection-level errors (network failures).

    THE PROBLEM: The browser's EventSource API fires 'error' events on the EventSource object
    for BOTH connection-level errors AND when the connection is first being established (if there's
    any hiccup). The addEventListener('error', ...) on line 145 will ALSO catch connection-level
    errors, not just server-sent "error" event messages.

    When a connection-level error fires:
    - The event is NOT a MessageEvent with `.data` — it's a plain Event
    - `JSON.parse(event.data)` will throw because event.data is undefined
    - The catch block on line 154 sets status: 'error', error: 'Download failed'
    - Then es.close() is called on line 161
    - The onerror handler on line 165 may also fire, setting "Connection to download stream lost"

    But the REAL issue is: EventSource automatically reconnects on transient errors. By calling
    es.close() in the addEventListener('error') handler (line 161), any transient connection
    hiccup permanently kills the SSE connection. The EventSource never gets a chance to reconnect.
  implication: |
    This is a confirmed bug. If EventSource fires a connection-level error event (which happens
    during initial connection establishment, network hiccups, or CORS failures), the
    addEventListener('error') catches it, tries to JSON.parse undefined data, falls to catch,
    sets "Download failed", and closes the connection permanently.

    The user sees: 0% progress, then "connection lost" (or "Download failed").

- timestamp: 2026-02-19T00:00:28Z
  checked: Comparison with working model download hub.py SSE pattern
  found: |
    The model hub.py download endpoint uses the EXACT same SSE pattern (asyncio.Queue + thread + EventSourceResponse).
    The useDownloadProgress.ts hook is shared between model and dataset downloads via the options parameter.

    If model downloads work correctly, then the backend pattern is sound.
    If model downloads ALSO sometimes fail, then the EventSource error handler bug affects both.

    The streamUrlBuilder for datasets correctly produces:
      http://127.0.0.1:8765/hub/datasets/download/{jobId}/stream

    The backend route is:
      router (prefix="/hub/datasets") + @router.get("/download/{job_id}/stream")
      = /hub/datasets/download/{job_id}/stream

    URL routing is correct.
  implication: The SSE URL routing is correct. The bug is in the frontend EventSource error handling.

- timestamp: 2026-02-19T00:00:30Z
  checked: Whether backend SSE event format matches what frontend expects
  found: |
    Backend hub_datasets.py yields: {"event": event_type, "data": json.dumps(event)}
    where event_type is "progress", "complete", or "error".

    Frontend listens for:
    - es.addEventListener('progress', ...) — expects data with {progress, status, message}
    - es.addEventListener('complete', ...) — expects data with {root_path, detected_format}
    - es.addEventListener('error', ...) — expects data with {message, error}

    The backend sends event_type from `event.get("type", "progress")`. The event dict includes
    a "type" key. The sse_starlette EventSourceResponse interprets {"event": ..., "data": ...}
    correctly to produce SSE wire format:
      event: progress\ndata: {...}\n\n

    This mapping is correct. The frontend addEventListener names match the backend event types.
  implication: Event format is correct. No mismatch here.

- timestamp: 2026-02-19T00:00:32Z
  checked: Race condition between POST /download and GET /stream
  found: |
    Flow:
    1. Frontend POSTs to /hub/datasets/download, gets back {job_id}
    2. Frontend sets jobId state, which triggers useDownloadProgress useEffect
    3. useEffect creates EventSource connecting to /hub/datasets/download/{job_id}/stream

    Meanwhile on backend:
    1. POST handler creates queue, stores in _download_jobs[job_id], starts thread
    2. Thread may send first "progress" event to queue almost immediately
    3. GET /stream handler checks if job_id in _download_jobs — it should be there

    POTENTIAL RACE: The thread could potentially finish the entire download AND the queue
    events could be consumed by... nobody, because the SSE stream isn't connected yet.
    But actually, the events sit in the asyncio.Queue until consumed. The GET /stream
    endpoint reads from the queue. As long as the frontend connects before the 300s timeout,
    events will be waiting in the queue.

    However, if the download thread crashes before the SSE connects, the error event sits
    in the queue and will be delivered when the SSE connects. This is fine.

    No race condition bug here.
  implication: No timing issue between POST and GET stream.

- timestamp: 2026-02-19T00:00:35Z
  checked: The exact "connection lost" error message origin
  found: |
    The string "Connection to download stream lost" appears in useDownloadProgress.ts line 170:
      `error: 'Connection to download stream lost'`

    This is in the `es.onerror` handler (line 165-173). This handler fires when EventSource
    encounters a connection-level error.

    The user reports seeing "connection lost" — this matches "Connection to download stream lost"
    from line 170. This confirms the EventSource connection itself is failing, not receiving a
    server-sent error event.

    Root cause chain:
    1. EventSource opens connection to SSE endpoint
    2. Something causes a connection-level error (could be CORS, could be initial connection timing)
    3. addEventListener('error') fires FIRST (because it's registered first)
    4. It tries JSON.parse(event.data) where event.data is undefined
    5. Catch block sets status='error', error='Download failed', calls es.close()
    6. onerror callback fires NEXT
    7. It sets error='Connection to download stream lost'
    8. But es is already closed from step 5

    The user sees "connection lost" because the onerror handler overwrites the error state
    set by addEventListener('error') catch block.
  implication: Confirms the connection-level error is the trigger, and the error message matches.

## Resolution

root_cause: |
  PRIMARY: The EventSource 'error' addEventListener in useDownloadProgress.ts (line 145)
  conflicts with connection-level error handling. The browser's EventSource fires an 'error'
  event for BOTH server-sent error messages AND connection-level failures. The handler at
  line 145 catches connection-level errors, fails to parse event.data (undefined), and
  immediately calls es.close(), permanently killing the connection. This prevents EventSource's
  built-in reconnection mechanism from working and causes the "Connection to download stream lost"
  error.

  SECONDARY: The CORS configuration in sidecar/main.py may not include the exact Origin
  header that the Tauri webview sends when creating an EventSource connection. If the Origin
  is "http://127.0.0.1:1420" instead of "http://localhost:1420", CORS would block the SSE
  connection entirely. This needs runtime verification but is a likely contributor.

fix: |
  1. In useDownloadProgress.ts: Differentiate between server-sent 'error' events and
     connection-level errors. Server-sent error events have event.data as a string.
     Connection-level errors do NOT. Check for event.data existence before parsing.
     Also: Do NOT call es.close() on connection-level errors to allow EventSource reconnection.
     Only close on server-sent error events (which indicate the download actually failed).

  2. In sidecar/main.py: Add "http://127.0.0.1:1420" to CORS allow_origins to cover
     the case where Tauri webview reports a 127.0.0.1 origin instead of localhost.
     (Belt-and-suspenders fix.)

verification: |
  TypeScript compiles cleanly with no errors (npx tsc --noEmit).
  Runtime verification pending — requires starting sidecar + Tauri app and
  triggering an actual HuggingFace dataset download.

files_changed:
  - src/hooks/useDownloadProgress.ts
  - sidecar/main.py
