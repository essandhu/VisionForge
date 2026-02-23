---
status: diagnosed
trigger: "HuggingFace dataset appears TWICE in the dataset list after downloading via the HF search modal"
created: 2026-02-23T00:00:00Z
updated: 2026-02-23T01:00:00Z
---

## Current Focus

hypothesis: CONFIRMED - Three interacting bugs cause the duplicate
test: Static analysis of data flow across 6 files
expecting: Identified mechanism for double entry
next_action: Return diagnosis

## Symptoms

expected: After downloading a HF dataset via the modal, it appears once in the sidebar list
actual: The dataset appears twice in the sidebar list
errors: None (no errors thrown)
reproduction: Open HF search modal, search for a dataset, select split, download, wait for completion
started: After implementing HF download feature

## Eliminated

- hypothesis: selectDataset cache warm-up adds a second entry
  evidence: selectDataset only calls sidecarPost for cache warming and setSelectedDatasetId -- never calls setDatasets to add an entry
  timestamp: 2026-02-23

- hypothesis: refreshDatasets (mount effect) re-runs after download and duplicates
  evidence: refreshDatasets replaces the entire array (not append). Its dependency [refreshDatasets] is stable (useCallback with []). Runs once on mount only.
  timestamp: 2026-02-23

- hypothesis: SSE complete event fires twice
  evidence: Server sends one complete event then returns (hub_datasets.py line 420). Client closes EventSource after receiving it. No reconnection path that would re-deliver.
  timestamp: 2026-02-23

- hypothesis: React StrictMode double-invokes the update effect
  evidence: StrictMode only double-invokes effects on MOUNT, not on UPDATE. The download-complete effect triggers on state change (update), not mount.
  timestamp: 2026-02-23

- hypothesis: React StrictMode double-invokes the state updater
  evidence: StrictMode calls updater functions twice but only applies the result once. Cannot produce duplicate entries.
  timestamp: 2026-02-23

## Evidence

- checked: useDatasetRegistry.ts line 48-53 (loadDatasetFolder)
  found: Calls loadDataset (Tauri command -> SQLite INSERT -> returns dataset), then appends to React state via setDatasets(prev => [...prev, dataset]). Each call = 1 DB row + 1 React state entry.

- checked: HubDatasetSearchModal.tsx line 427-447 (download-complete useEffect)
  found: |
    The effect depends on [downloadProgress.status, downloadProgress.downloadedPath, activeRepoId, onDownloadComplete, onClose].
    The setTimeout callback is ASYNC: await onDownloadComplete(...) then onClose().
    The onClose prop is an inline arrow function (DatasetRegistryPanel.tsx line 212) -- new reference every render.

- checked: DatasetRegistryPanel.tsx line 212
  found: onClose={() => setHubModalOpen(false)} -- inline arrow, not memoized. New function reference on every render of DatasetRegistryPanel.

- checked: React 18 batching behavior with async/await
  found: |
    React 18 automatic batching works within a single synchronous execution context.
    An await creates a microtask boundary. State updates before the await are in one batch;
    state updates after the await resume are in a separate batch.
    In the setTimeout callback: setDatasets + setSelectedDatasetId (inside loadDatasetFolder,
    before the await resolves in the caller) are batch 1. onClose() (after the await) is batch 2.

- checked: datasets.rs line 140-157 (SQLite INSERT)
  found: Plain INSERT INTO datasets, no ON CONFLICT / UPSERT. Each call creates a new row.

- checked: datasets.py line 95 (sidecar inspect endpoint)
  found: dataset_id = request.dataset_id or str(uuid.uuid4()). Tauri's load_dataset doesn't pass dataset_id, so each call generates a fresh UUID.

- checked: datasets migration (20260219000000_datasets.sql)
  found: No UNIQUE constraint on root_path. Only PRIMARY KEY on id. Multiple rows with same root_path but different ids are allowed.

- checked: Model HubSearchModal.tsx line 319 (comparison with working model version)
  found: The model version's setTimeout callback is NOT async (no await). onDownloadComplete and onClose run synchronously together, all in one React batch. No async gap = no race condition.

## Resolution

root_cause: |
  Three interacting bugs cause the duplicate entry:

  **Bug 1 (Trigger): Unstable `onClose` prop** -- DatasetRegistryPanel.tsx line 212 passes
  `onClose={() => setHubModalOpen(false)}` as an inline arrow function. This creates a new
  reference on every render and is included in the download-complete useEffect's dependency array.

  **Bug 2 (Mechanism): Async setTimeout callback creates a race window** -- HubDatasetSearchModal.tsx
  line 435-437 uses `async () => { await onDownloadComplete(...); onClose(); }`. The `await`
  creates a microtask boundary that splits React's batching:
  - Batch 1: setDatasets + setSelectedDatasetId (from loadDatasetFolder, before await resolves)
  - Batch 2: setHubModalOpen(false) (from onClose, after await resumes)

  Between batch 1 and batch 2, React re-renders DatasetRegistryPanel with updated datasets.
  This re-render creates a new onClose reference, which triggers the useEffect to re-run.
  Since activeRepoId hasn't been reset yet (that happens via the isOpen cleanup effect, which
  only runs after batch 2 sets isOpen=false), the effect condition is still true and a NEW
  800ms timer is created. This second timer fires and calls loadDatasetFolder a second time.

  **Bug 3 (No safety net): No deduplication at any layer** -- The SQLite schema has no UNIQUE
  constraint on root_path. The Rust load_dataset command does a plain INSERT. The sidecar
  generates a new UUID each time. The frontend state updater blindly appends. Nothing prevents
  the second call from creating a genuine duplicate.

  The model download flow does NOT have this bug because its setTimeout callback is synchronous
  (no async/await), so onDownloadComplete and onClose are in the same React batch.

fix: |
  Fix 1: Memoize onClose in DatasetRegistryPanel.tsx
  Fix 2: Add a completedRef guard in the download-complete useEffect (or remove async from setTimeout callback)
  Fix 3: Add UNIQUE constraint on root_path (or use INSERT OR REPLACE) in the datasets table

verification: pending
files_changed: []
