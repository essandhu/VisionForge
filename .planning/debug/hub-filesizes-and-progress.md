---
status: diagnosed
trigger: "Investigate two related issues: file sizes show 'unknown' in Hub modal, progress bar stuck at 0%"
created: 2026-02-19T00:00:00Z
updated: 2026-02-19T00:00:00Z
---

## Current Focus

hypothesis: Both issues have confirmed root causes (see Resolution)
test: N/A - investigation complete
expecting: N/A
next_action: Implement fixes per resolution

## Symptoms

expected: File sizes should display actual byte counts; progress bar should show incremental download progress
actual: File sizes all show "Unknown size"; progress bar stays at 0% until download completes then jumps to 100%
errors: No errors thrown — silent data issues
reproduction: Search for any model in Hub modal, click to browse files. Start any download.
started: Since initial implementation

## Eliminated

(none — first hypotheses were confirmed)

## Evidence

- timestamp: 2026-02-19T00:01:00Z
  checked: HfApi.list_models signature in installed huggingface_hub v1.4.1
  found: list_models does NOT have a files_metadata parameter. Only has full, cardData, fetch_config etc.
  implication: list_models cannot return file sizes even with full=True

- timestamp: 2026-02-19T00:02:00Z
  checked: Live test of list_models(search='google/vit-base-patch16-224', limit=1, full=True).siblings
  found: All sibling objects have size=None, lfs=None (only rfilename populated)
  implication: Confirms list_models never returns file size data

- timestamp: 2026-02-19T00:03:00Z
  checked: HfApi.model_info signature
  found: model_info HAS a files_metadata parameter (default=False)
  implication: model_info is the correct API to get file sizes

- timestamp: 2026-02-19T00:04:00Z
  checked: Live test of model_info('google/vit-base-patch16-224', files_metadata=True).siblings
  found: All sibling objects have size populated (e.g., model.safetensors size=346293852, config.json size=69665)
  implication: Confirms model_info with files_metadata=True is the fix for Issue 1

- timestamp: 2026-02-19T00:05:00Z
  checked: tqdm disable behavior in sidecar context (non-TTY process)
  found: sys.stderr.isatty()=False, sys.stdout.isatty()=False in sidecar process
  implication: tqdm auto-detection will disable progress bars

- timestamp: 2026-02-19T00:06:00Z
  checked: _get_progress_bar_context in huggingface_hub/file_download.py
  found: Passes disable=is_tqdm_disabled(log_level=logger.getEffectiveLevel()) which returns None
  implication: disable=None passed to tqdm constructor

- timestamp: 2026-02-19T00:07:00Z
  checked: HF tqdm __init__ -> calls are_progress_bars_disabled(name) -> returns False -> does NOT override disable
  found: disable=None flows through to standard tqdm.__init__
  implication: Standard tqdm behavior for disable=None applies

- timestamp: 2026-02-19T00:08:00Z
  checked: Standard tqdm behavior with disable=None in non-TTY context
  found: disable=None means "auto-detect via isatty()" -> since sidecar has no TTY -> disable=True
  implication: When disabled, super().update(n) is a no-op and self.n never increments

- timestamp: 2026-02-19T00:09:00Z
  checked: Direct simulation of _ProgressReporter with disable=True
  found: update() fires, puts events on queue, but self.n=0 always, so progress=0% always
  implication: Confirms exact mechanism — progress events ARE sent but all say 0%

- timestamp: 2026-02-19T00:10:00Z
  checked: Frontend SSE handling in useDownloadProgress.ts
  found: Correctly listens for 'progress', 'complete', 'error' events matching backend naming. Correctly parses progress/downloaded_bytes/total_bytes.
  implication: Frontend is not the issue — the backend sends 0% progress data

## Resolution

root_cause: |
  ISSUE 1 (File sizes "unknown"):
    sidecar/routers/hub.py line 154-160 — search_hub() uses HfApi.list_models() which does NOT populate
    sibling.size even with full=True. The list_models API only returns filenames in the siblings list.
    getattr(sibling, "size", None) always returns None. The frontend formatSize() at
    HubSearchModal.tsx line 27 correctly shows "Unknown size" for null/0 values.

  ISSUE 2 (Progress bar stuck at 0%):
    sidecar/routers/hub.py lines 48-70 — _ProgressReporter subclasses HF tqdm but inherits tqdm's
    TTY auto-detection. The sidecar runs as a Tauri-managed subprocess with no TTY (isatty()=False).
    The _get_progress_bar_context in huggingface_hub passes disable=None to the tqdm constructor.
    None means "auto-detect" -> no TTY -> disable=True. When disabled, tqdm's update() is a no-op:
    self.n never increments. The _ProgressReporter.update() calls super().update(n) (no-op), then reads
    self.n (still 0) and self.total (set correctly), computing progress = 0/total = 0% every time.
    Progress events ARE sent via SSE but all contain progress=0%. The frontend correctly displays 0%.
    When download completes, the "complete" event triggers the frontend to set progress=100%.

fix: (not yet applied — research only)
verification: (not yet applied)
files_changed: []

### Fix Directions

**Issue 1 fix:**
In sidecar/routers/hub.py search_hub(), after getting the model list, use HfApi.model_info(repo_id, files_metadata=True)
for the selected model to get file sizes. Two approaches:
  A) Quick: Add a separate endpoint GET /hub/models/{repo_id}/files that calls model_info with files_metadata=True.
     The frontend would call this when a user clicks on a model to browse its files.
  B) Inline: Iterate results from list_models and call model_info for each (slow — N+1 API calls).
  Option A is recommended.

**Issue 2 fix:**
In _ProgressReporter.__init__(), after calling super().__init__(), force self.disable = False.
Or override update() to manually track bytes without relying on self.n from the disabled tqdm:
  def update(self, n=1):
      super().update(n)
      self._downloaded += n  # track independently
      if self._queue and self._loop and self.total:
          progress = min(1.0, self._downloaded / self.total)
          ...
The simplest fix: in __init__, after super().__init__(), add self.disable = False.
This ensures self.n increments on update() regardless of TTY detection.
