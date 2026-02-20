---
status: diagnosed
trigger: "dataset thumbnail samples flicker then show 'no samples found' in VisionForge"
created: 2026-02-19T00:00:00Z
updated: 2026-02-19T00:00:00Z
---

## Current Focus

hypothesis: CONFIRMED - dataset_id mismatch between Rust SQLite record and Python sidecar cache
test: Traced full ID chain from sidecar inspect -> Rust load_dataset -> SQLite -> frontend -> fetch
expecting: Two different IDs generated independently for the same dataset
next_action: Report root cause

## Symptoms

expected: When a dataset is selected, the thumbnail grid should load sample images from GET /datasets/{id}/samples
actual: Thumbnail grid briefly flickers then shows "no samples found". Pagination count is correct but every page is empty.
errors: Sidecar returns HTTP 422 "Dataset '<hex-id>' not found in cache" -- swallowed by console.warn in DatasetBrowser catch block
reproduction: Select any dataset in the detail panel
started: Unknown

## Eliminated

- hypothesis: Fetch URL may be malformed
  evidence: URL construction in DatasetBrowser.tsx line 172 is correct `/datasets/${datasetId}/samples?offset=...&limit=...`
  timestamp: 2026-02-19

- hypothesis: React StrictMode double-render race condition
  evidence: The useEffect has a proper `cancelled` flag cleanup (lines 168,194). Even if double-rendered, the issue is the ID mismatch causing 422s, not a race.
  timestamp: 2026-02-19

- hypothesis: useEffect dependency array causes re-fetches clearing state
  evidence: Dependencies [datasetId, page, selectedClasses] are correct and stable. The reset useEffect on [datasetId, sampleCount] properly clears on dataset change. Not the issue.
  timestamp: 2026-02-19

## Evidence

- timestamp: 2026-02-19
  checked: sidecar/routers/datasets.py inspect_dataset_endpoint (line 63)
  found: Generates `dataset_id = str(uuid.uuid4())`, stores in `_datasets_cache[dataset_id]`
  implication: Sidecar cache is keyed by a UUID generated at inspect time

- timestamp: 2026-02-19
  checked: src-tauri/src/datasets.rs load_dataset (line 126)
  found: Generates its own `id = generate_id()` (hex string from time+hash), ignoring the sidecar's `dataset_id`
  implication: SQLite record has a completely different ID than the sidecar cache key

- timestamp: 2026-02-19
  checked: src-tauri/src/datasets.rs load_dataset (lines 101-104, 128, 152-164)
  found: Entire sidecar response (including `dataset_id`) is stored as `metadata` JSON, but the record's `id` field uses the Rust-generated hex ID
  implication: The sidecar UUID is buried inside metadata but never used as the primary ID

- timestamp: 2026-02-19
  checked: src/components/DatasetRegistry/DatasetDetail.tsx (line 287)
  found: Passes `dataset.id` (Rust hex ID from SQLite) to DatasetBrowser as `datasetId` prop
  implication: Frontend uses the SQLite hex ID for all sidecar API calls

- timestamp: 2026-02-19
  checked: src/components/DatasetRegistry/DatasetBrowser.tsx (line 172)
  found: Fetches `/datasets/${datasetId}/samples` using the SQLite hex ID
  implication: Request hits sidecar with wrong ID

- timestamp: 2026-02-19
  checked: sidecar/routers/datasets.py list_samples (lines 87-97)
  found: `_datasets_cache.get(dataset_id)` returns None for the hex ID, returns 422 error
  implication: Sidecar correctly reports cache miss, but the real problem is the ID mismatch

- timestamp: 2026-02-19
  checked: src/lib/sidecar.ts sidecarFetch (lines 53-54)
  found: Throws Error on non-ok responses (422 is not ok)
  implication: Error propagates to DatasetBrowser catch block

- timestamp: 2026-02-19
  checked: src/components/DatasetRegistry/DatasetBrowser.tsx (lines 184-189)
  found: Catch block logs `console.warn('DatasetBrowser: failed to fetch samples', err)` and sets `setSamples([])`
  implication: Error is swallowed as a warning, empty samples triggers "No samples found" UI

- timestamp: 2026-02-19
  checked: Pagination behavior
  found: `sampleCount` is passed as a prop from the SQLite record (which correctly stored the count from inspect), never depends on sidecar cache
  implication: Explains why pagination appears correct while samples are empty

## Resolution

root_cause: |
  ID MISMATCH between two independently generated identifiers for the same dataset.

  The sidecar's POST /datasets/inspect endpoint generates a UUID (`dataset_id = str(uuid.uuid4())`)
  and stores dataset metadata in `_datasets_cache[uuid]`.

  The Rust load_dataset command calls that endpoint, receives the response (including the UUID),
  but then generates its OWN ID (`id = generate_id()` -- a hex string) for the SQLite record.
  The sidecar's UUID is buried inside the metadata JSON blob but never extracted or used.

  When the frontend fetches samples, it uses the SQLite hex ID (from `dataset.id`), but the
  sidecar cache is keyed by the UUID. The cache lookup fails, returning HTTP 422, which the
  frontend catch block swallows and shows "No samples found".

  SECONDARY ISSUE: Even if IDs matched, `_datasets_cache` is ephemeral (in-memory dict).
  If the sidecar process restarts, all cached datasets are lost and samples become unfetchable
  until re-inspected. This is an architectural gap but not the immediate bug.

fix: |
  Two options (pick one):

  OPTION A (Minimal fix - use sidecar's dataset_id as the SQLite ID):
  In src-tauri/src/datasets.rs load_dataset, extract `dataset_id` from the sidecar response
  and use it as the SQLite record ID instead of calling generate_id():
    let id = metadata.get("dataset_id").and_then(|v| v.as_str()).unwrap_or(...).to_string();

  OPTION B (Better architecture - store sidecar_id separately):
  1. Add a `sidecar_id` column to the datasets table
  2. Extract and store the sidecar's dataset_id separately
  3. Have DatasetBrowser use `metadata.dataset_id` (or a dedicated `sidecar_id` prop) for fetch URLs
  4. On sidecar restart, re-inspect and update the sidecar_id

  Either way, the frontend must send the sidecar's UUID when calling sidecar endpoints.

verification:
files_changed: []
