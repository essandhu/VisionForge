---
status: diagnosed
trigger: "clicking a dataset in sidebar does NOT change active dataset or update the UI"
created: 2026-02-23T00:00:00Z
updated: 2026-02-23T00:10:00Z
---

## Current Focus

hypothesis: CONFIRMED — selectDataset gates setSelectedDatasetId behind an await on a network call that can hang or be slow
test: Code trace of entire call chain from onClick to state update
expecting: N/A — root cause confirmed
next_action: Return diagnosis

## Symptoms

expected: Clicking a dataset in sidebar highlights it and shows detail panel
actual: Click does nothing — no highlight, no detail panel update
errors: None visible (errors are silently caught)
reproduction: Click any dataset in the sidebar list
started: After recent change making selectDataset async with sidecarPost warm-up

## Eliminated

- hypothesis: async onClick handlers don't work in React
  evidence: They do work — React onClick handlers can return promises, they're just fire-and-forget. The returned Promise is ignored but the function still executes.
  timestamp: 2026-02-23T00:05:00Z

- hypothesis: Dependency array change [datasets] causes callback identity instability
  evidence: While [datasets] does cause re-creation on every datasets change, this is normal React behavior and would only cause extra renders, not prevent the callback from executing at all. The callback still works when called.
  timestamp: 2026-02-23T00:06:00Z

- hypothesis: Type mismatch (Promise<void> vs void) causes silent failure
  evidence: TypeScript allows assigning `() => Promise<void>` to `() => void` — this is by design. The function is still called correctly; the returned Promise is simply ignored. This is NOT the bug.
  timestamp: 2026-02-23T00:06:00Z

## Evidence

- timestamp: 2026-02-23T00:01:00Z
  checked: useDatasetRegistry.ts interface definition (line 10)
  found: selectDataset is typed as `(id: string | null) => void` (sync return)
  implication: Interface declares sync but implementation is async — callers won't await

- timestamp: 2026-02-23T00:02:00Z
  checked: useDatasetRegistry.ts selectDataset implementation (lines 61-78)
  found: Function is `async (id: string | null) => {...}` which returns Promise<void>
  implication: setSelectedDatasetId on line 77 is only reached AFTER the await on line 68 resolves

- timestamp: 2026-02-23T00:03:00Z
  checked: DatasetCard.tsx onClick handler (line 38)
  found: `onClick={() => onSelect(dataset.id)}` — fire and forget, no await
  implication: The Promise returned by the async selectDataset is NOT awaited by the caller. If the Promise rejects unhandled, the catch on line 72 handles it. But if the sidecarPost HANGS (never resolves/rejects), the setSelectedDatasetId on line 77 is NEVER reached.

- timestamp: 2026-02-23T00:04:00Z
  checked: sidecar.ts sidecarPost (lines 70-77) and sidecarFetch (lines 47-57)
  found: Uses native fetch() with NO timeout. fetch() default browser timeout is 300+ seconds. sidecarFetch throws on non-ok responses (line 53-54), which IS caught by the try/catch.
  implication: If sidecar responds with HTTP error, the catch handles it and setSelectedDatasetId IS called. But if sidecar is DOWN or the endpoint is SLOW (e.g. inspect_dataset parses a large dataset), the await blocks for potentially minutes.

- timestamp: 2026-02-23T00:05:00Z
  checked: sidecar/routers/datasets.py inspect_dataset_endpoint (lines 71-100)
  found: Calls inspect_dataset(root_path) which re-parses the entire dataset from disk. For HuggingFace datasets (parse_huggingface), this loads Arrow files and iterates up to 10,000 samples one by one (line 530-556). For COCO, it reads and parses the full annotation JSON.
  implication: This is a HEAVY operation. For large datasets, this can take many seconds. During this time, the user's click appears completely unresponsive.

- timestamp: 2026-02-23T00:06:00Z
  checked: The critical ordering in selectDataset (lines 61-78)
  found: The await is BLOCKING the state update. The code structure is: `await sidecarPost(...)` THEN `setSelectedDatasetId(id)`. The state update cannot happen until the network request completes.
  implication: This is a design flaw — the UI responsiveness is coupled to network/backend latency. The original code was `setSelectedDatasetId(id)` with no blocking call.

- timestamp: 2026-02-23T00:07:00Z
  checked: Whether the sidecarPost call is even necessary before selection
  found: The comment says "Warm up sidecar cache — may have been lost on sidecar restart. Runs before setSelectedDatasetId so cache is ready when DatasetBrowser fetches." But DatasetBrowser already handles the cold-cache case — it fetches samples via GET /datasets/{id}/samples, and if the cache is cold, the endpoint returns 422 with an error message. DatasetBrowser catches this and shows empty state (line 184-188).
  implication: The warm-up is an optimization but should NOT block the UI. It should be fire-and-forget.

## Resolution

root_cause: In `C:/Users/erick/Projects/VisionForge/src/hooks/useDatasetRegistry.ts` lines 61-78, the `selectDataset` function was changed from synchronous to async. It now `await`s `sidecarPost('/datasets/inspect', ...)` (line 68) BEFORE calling `setSelectedDatasetId(id)` (line 77). This means the React state update that drives the entire UI (highlighting the selected card, rendering the detail panel) is gated behind a network round-trip to the Python sidecar backend. If the sidecar is slow (parsing a large dataset can take seconds), down, or unreachable, `setSelectedDatasetId` is never called or called after a very long delay, making clicks appear completely broken.

fix:
verification:
files_changed: []
