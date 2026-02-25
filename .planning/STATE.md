---
gsd_state_version: 1.0
milestone: v1.0
milestone_name: milestone
status: unknown
last_updated: "2026-02-25T22:18:48.011Z"
progress:
  total_phases: 4
  completed_phases: 4
  total_plans: 31
  completed_plans: 31
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-02-18)

**Core value:** Engineers can load any vision model, run it against any dataset, and immediately see where it succeeds, where it fails, why it fails, and how it performs operationally — all in one beautiful, local tool.
**Current focus:** Phase 4 (Benchmark Execution) — 8 PLANS COMPLETE (including gap closure plans 04-07 and 04-08). All UAT gaps closed.

## Current Position

Phase: 4 of 9 (Benchmark Execution) — COMPLETE (with gap closures)
Plan: 8 of 8 in current phase (complete — error-status handler gap closed, UAT test 6 fixed)
Status: Phase 04-08 complete — error useEffect in App.tsx persists 'error' to SQLite, refreshes run history, clears activeRunId
Last activity: 2026-02-25 — Plan 04-08 complete: 1 file modified (src/App.tsx), 32-line insertion

Progress: [██████████] 100% (Phase 04 complete)

## Performance Metrics

**Velocity:**
- Total plans completed: 17
- Average duration: 2.8 min
- Total execution time: 0.73 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 01-foundation | 7/7 | 18 min | 2.6 min |
| 02-model-registry | 6/6 | 21 min | 3.5 min |
| 03-dataset-registry | 9/9 | 31 min | 3.4 min |
| 04-benchmark-execution | 3/5 | 14 min | 4.7 min |

**Recent Trend:**
- Last 5 plans: 04-03 (4 min), 04-02 (5 min), 04-01 (5 min), 03-09 (4 min), 03-07 (3 min)
- Trend: Stable

*Updated after each plan completion*
| Phase 04-benchmark-execution P01 | 5 | 2 tasks | 8 files |
| Phase 04-benchmark-execution P02 | 5 | 2 tasks | 2 files |
| Phase 04-benchmark-execution P03 | 4 | 2 tasks | 6 files |
| Phase 04-benchmark-execution P04 | 4 | 2 tasks | 4 files |
| Phase 04-benchmark-execution P05 | 7 | 2 tasks | 3 files |
| Phase 04-benchmark-execution P06 | 1 | 1 tasks | 1 files |
| Phase 04-benchmark-execution P08 | 1 | 1 tasks | 1 files |
| Phase 04-benchmark-execution P07 | 3 | 2 tasks | 2 files |

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [Pre-Phase 1]: Tauri 2.x (Rust + React) chosen over Electron for smaller binary and native feel
- [Pre-Phase 1]: PyTorch + ONNX Runtime dual backend — PyTorch for flexibility, ONNX for profiling analysis
- [Pre-Phase 1]: Python sidecar over embedded Python — isolates ML runtime, easier dependency management
- [Pre-Phase 1]: FastAPI + SSE for Rust-to-Python IPC (HTTP localhost, not stdio or gRPC)
- [Pre-Phase 1]: Project-based organization for all models, datasets, and runs
- [01-01]: Used SqliteConnectOptions builder (not FromStr URL) for cleaner SQLite path config on Windows
- [01-01]: Runtime sqlx::query() not compile-time sqlx::query!() to avoid DATABASE_URL requirement at build time
- [01-01]: DbPool newtype struct for Tauri managed state type uniqueness
- [01-02]: subprocess.run() used instead of os.execv() for uvicorn launch — on Windows os.execv orphans the uvicorn child when Tauri kills the bootstrap PID; subprocess.run() keeps the parent alive and OS terminates child with parent
- [01-02]: GPU detection cached at module level — CUDA init is expensive; cache invalidated via ?refresh=true on /system/info
- [01-02]: detect_compute_device() never raises — all detection paths independently wrapped so partial installs degrade gracefully
- [01-03]: SidecarState Arc cloned before .manage() so RunEvent::Exit closure can capture it — Tauri takes ownership via .manage(), cloning the inner Arc<Mutex<>> is the idiomatic workaround
- [01-03]: python/python3 fallback in spawn_sidecar — Windows uses `python`, macOS Ventura+ only has `python3`; covering both ensures cross-platform correctness
- [01-03]: Static splashscreen (no Tauri API JS imports) — Rust drives the window transition, avoiding bundler complexity for a separate HTML file
- [01-03]: Health check timeout 120s — generous first-launch budget for pip install; subsequent launches take ~2-3s as venv already exists
- [01-04]: useSidecarHealth hoisted to App.tsx and passed as prop — avoids two parallel SSE connections when both StatusDashboard and StatusBar need health state
- [01-04]: SIDECAR_URL as plain constant (not import.meta.env) — tsconfig.json lacks vite/client reference; constant is simpler and correct for fixed-port Phase 1
- [01-04]: DevConsole always mounted (not conditionally rendered) — Tauri event listeners persist in background so sidecar log accumulates before user opens the console
- [01-05]: Placeholder icon uses V polygon on slate-900 background to match the app's design language; to be replaced with branded icon before release
- [01-05]: Tauri 2.x requires explicit trait imports: use tauri::{Emitter, Manager} wherever .emit(), .manage(), .get_webview_window() are called
- [Phase 01]: Splashscreen served from public/ not src/: Vite only exposes public/ contents at root URL; files in src/ require explicit module imports
- [Phase 01]: CORS must include both http://tauri.localhost and https://tauri.localhost: Windows WebView2 sends HTTP origin in Tauri 2.x, HTTPS variant alone blocks all system info requests
- [Phase 01]: Empty err.message guard in useSystemInfo: (err instanceof Error && err.message) guards against opaque CORS errors that produce empty string, preventing silent infinite loading state
- [01-07]: DbPool extended to two-field newtype (SqlitePool, String) — path needed by get_db_status without adding a separate managed state type
- [01-07]: query_scalar with CAST(version AS TEXT) for _sqlx_migrations — version column is INTEGER; cast ensures String decode; avoids row struct definition
- [01-07]: tauri-plugin-http required for any fetch() from Tauri 2.x WebView; HTTP permissions scoped to 127.0.0.1:8765/** only (least-privilege)
- [02-01]: weights_only=True enforced in PyTorch loader — weights_only=False rejected (arbitrary pickle execution is a security risk)
- [02-01]: Binary header parsing for SafeTensors via struct.unpack + json.loads avoids loading tensor data during inspection — critical for large models
- [02-01]: ONNX initializer name set used to filter graph.input — required for opset<9 models that embed weights as inputs
- [02-01]: ID generation via SystemTime + DefaultHasher avoids adding uuid crate while producing unique model IDs
- [02-01]: layer_summary capped at 200 entries for all formats — prevents JSON payload bloat for very large models
- [Phase 02-02]: react-resizable-panels v4 uses Group/Panel/Separator and orientation= (not PanelGroup/PanelResizeHandle/direction=)
- [Phase 02-02]: useModelRegistry hoisted to App.tsx root (props-down pattern) — avoids duplicate Tauri IPC state shared between sidebar and future detail panel
- [Phase 02-02]: Tauri onDragDropEvent used for drag-drop (not HTML5 drag events) — required to get real filesystem paths for load_model invoke
- [02-03]: ModelDetail syncs all local UI state via useEffect keyed on model.id — prevents stale state when switching between models
- [02-03]: LayerTree shows first 50 entries with show-all pagination — sidecar caps at 200 but 200 flat rows with filter is manageable
- [02-03]: updateModelEntry co-located in useModelRegistry hook alongside loadModelFile/removeModel — keeps IPC + state sync centralized
- [02-03]: Tag operations are optimistic — local state updated immediately, IPC fires async; consistent with low-latency UX expectations
- [02-04]: hf_hub_download() runs in daemon threading.Thread — synchronous requests under the hood would block event loop if called in async context
- [02-04]: tqdm_class lambda pattern wraps _ProgressReporter per-call to capture job_id/loop/queue closure (Research Pitfall 5)
- [02-04]: HfApi.list_models() uses keyword args (filter=, sort=, direction=) not deprecated ModelFilter class
- [02-04]: ResultsPanel extracted as separate component to avoid TypeScript narrowing selectedModel to never in JSX ternary else branch
- [02-04]: load_model Rust command accepts Option<String> hub_repo_id — inserts source="huggingface" when provided, "local" otherwise
- [02-05]: react-resizable-panels v4 numeric defaultSize={25} = 25px, not 25% — must use string "25%" for percentage sizing
- [02-05]: minSize="280px" (pixel absolute) preferred over percentage for sidebar minimum — ensures toolbar buttons always fit regardless of window width
- [02-05]: h-screen instead of min-h-screen on outer container — min-h-screen allows page to grow taller than viewport, breaking IDE-style fixed layout
- [Phase 02-model-registry]: HfApi.model_info(files_metadata=True) is the only HF Hub API that populates file sizes — list_models(full=True) does not populate sibling.size
- [Phase 02-model-registry]: tqdm non-TTY fix: self.disable = False after super().__init__() overrides auto-detection that disables progress in subprocess contexts
- [02-06]: Dynamic bind_idx counter over hardcoded ?2/?3 in update_model: SQL positional parameters must match sequential .bind() order; when display_name is None tags was binding to position 2 but SQL expected ?3
- [02-06]: Cancelled flag over unlisten?.() optional chaining in useModelDrop: cleanup may run before await resolves in StrictMode; optional chaining on undefined is a no-op so first listener leaks
- [02-06]: Re-throw after rollback in updateModelEntry: caller (ModelDetail.tsx) needs to know backend failed to revert own local tag state
- [03-01]: Pure Python stdlib (json, xml.etree.ElementTree) for COCO/VOC parsing — no pycocotools required for polygon annotations
- [03-01]: detect_format checks COCO before VOC before ImageNet — order matters because some COCO datasets also have image subdirs
- [03-01]: COCO internal indexes (_categories_map, _ann_by_image) stored in cache with _ prefix to exclude from API responses
- [03-01]: datasets>=2.0.0 added to requirements.txt now for HuggingFace Plan 04 cold-start avoidance
- [03-01]: derive_display_name for datasets uses last directory component (not file stem like models) — datasets are folders
- [Phase 03-02]: Tab bar uses border-b-2 border-blue-500 for active tab at h-9 height; dataset format badges use purple/teal/amber distinct from model colors; useDatasetDrop applies cancelled flag pattern (Decision 02-06)
- [03-03]: Canvas painter's order draws masks then bboxes then keypoints — masks as background, boxes mid, keypoints on top — maximizes readability for overlapping annotations
- [03-03]: loading=lazy on img plus 50-sample page size — two-layer lazy strategy prevents request storms for large datasets
- [03-03]: Deterministic per-class color via djb2 hash mod 20-color palette — shared pure function between DatasetBrowser and DatasetDetail ensures chip strip and class breakdown dots match thumbnail overlays without prop threading
- [03-04]: useDownloadProgress extended with streamUrlBuilder/completePathKey options — backward-compatible options object allows reuse for both model (/hub/download/) and dataset (/hub/datasets/download/) SSE streams without duplication
- [03-04]: load_dataset() runs in daemon threading.Thread (not async) — synchronous requests internally block event loop; mirrors 02-04 hf_hub_download decision
- [03-04]: HfApi.list_datasets() uses keyword args — no deprecated DatasetFilter class, consistent with 02-04 list_models() decision
- [03-04]: load_dataset_builder() for dataset info without downloading — fallback to get_dataset_split_names() when builder fails; graceful degradation for gated/trust_remote_code datasets
- [03-05]: Sidecar UUID as authoritative dataset ID — Rust load_dataset extracts dataset_id from inspect response and uses it as SQLite record ID; generate_id() retained as unwrap_or_else fallback only; fixes sidecar cache lookup mismatch
- [03-05]: EventSource error discrimination via typeof event.data === 'string' — connection-level errors produce plain Event (no .data), server-sent error frames have string .data; check before JSON.parse prevents false es.close() on transient network hiccups
- [03-05]: retryCount in onerror over immediate close — allows EventSource built-in reconnection for up to 3 transient failures before escalating to error state; preserves browser's auto-reconnect primitive
- [03-05]: http://127.0.0.1:1420 added to CORS allow_origins — belt-and-suspenders alongside EventSource handler fix; Tauri webview may send 127.0.0.1 origin instead of localhost for EventSource connections
- [03-06]: Sample index included in list_samples response via public_sample["index"] = idx — idx already computed correctly in all format branches; only the dict inclusion was missing; fixes all thumbnail URL construction (was producing .../undefined/thumbnail)
- [03-06]: Explicit has_segmentation: False and has_keypoints: False in parse_voc() and parse_imagenet() — avoids relying on JS undefined-to-false coercion; makes metadata schema consistent across all three format parsers
- [03-07]: HF detection placed before COCO in detect_format() — rglob("*.json") in COCO check would match dataset_info.json; putting HF first is explicit and avoids ambiguity
- [03-07]: parse_huggingface() uses datasets.load_from_disk(info_file.parent) not root — load_from_disk needs the directory containing dataset_info.json, which may be nested under the repo root
- [03-07]: Arrow thumbnail loading per-request acceptable — datasets library memory-maps Arrow files so load_from_disk is near-instant; ds[i] reads only the requested row
- [03-07]: _hf_info_dir stored as internal field (underscore prefix) — same convention as _categories_map and _ann_by_image, excluded from public API responses
- [03-09]: threading.Timer heartbeat for SSE keep-alive during load_dataset() — _run_dataset_download runs in thread, not async; asyncio.run_coroutine_threadsafe posts heartbeat events back to the event loop queue every 15s; cancelled in finally block to guarantee cleanup
- [03-09]: Plain def for CPU-intensive FastAPI endpoints — async def blocks the uvicorn event loop during annotation parsing; plain def gets dispatched to anyio thread pool automatically; no other code changes needed
- [03-09]: retryCount reset on all successful SSE event types (progress, complete, heartbeat) — resets on any received event prevents accumulated count from earlier transient blips exhausting retry budget during healthy long downloads
- [Phase 03-dataset-registry]: Optimistic selectDataset: setSelectedDatasetId called first, sidecar fire-and-forget — UI responsiveness over cache warmth
- [Phase 03-dataset-registry]: Promise.resolve wrap for onDownloadComplete: handles void|Promise<void> prop type without changing interface
- [Phase 03-dataset-registry]: INSERT OR REPLACE in datasets.rs: upsert by PK prevents duplicate rows when same root_path/dataset_id redownloaded
- [04-02]: SafeTensors inference raises ValueError — cannot run inference without architecture class; state-dict wrapper returns zero tensor with warning rather than crashing
- [04-02]: metrics.compute() called ONCE at end of inference loop only — lightweight live accuracy ratio tracked per-batch manually; avoids 10-100x slowdown from MeanAveragePrecision full sort per batch (Research Pitfall 3)
- [04-02]: HuggingFace dataset loader: Dataset.from_file(arrow) first, load_dataset("parquet") fallback, load_from_disk last — matches dataset_inspector.py Arrow-first loading pattern
- [04-02]: Per-sample predictions capped at 10000 — prevents SQLite payload bloat; drill-down queries filter stored predictions by (true_class, pred_class) on demand
- [Phase 04-benchmark-execution]: useRunProgress hoisted to App.tsx root alongside useRunRegistry to avoid duplicate SSE connections for FloatingRunIndicator and RunProgressDashboard
- [Phase 04-benchmark-execution]: Completion effect calls updateRunStatus BEFORE selectRun — prevents Plan 04 results view from getting stub row with empty metrics from getRun()
- [04-04]: Recharts 3.x Bar onClick uses BarRectangleItem (not BarChart onClick MouseHandlerDataParam) — activePayload removed from CategoricalChartFunc in v3; use Bar's own onClick prop with .payload for data row access
- [04-04]: Sticky header + scrollable body table: use separate thead table (sticky) above overflow-y-auto div containing tbody table — enables sticky column headers without CSS position limitations
- [Phase 04-05]: CellDrilldownPanel uses absolute positioning inside relative overflow-hidden container on matrix card — avoids portal/z-index conflicts while keeping panel scoped to Section 4
- [Phase 04-05]: classNames derived from run.per_class in RunResultsView — SamplePrediction stores only indices; per_class is indexed in class order and contains class_name strings, no extra prop threading needed
- [Phase 04-05]: Konva tooltip Group uses listening={false} — prevents tooltip from capturing mouse events and causing cell hover flicker
- [Phase 04-benchmark-execution]: No architectural decisions required — three targeted one-line insertions fix the positional argument mismatch between runs.py and inference_engine.run_inference()
- [Phase 04-benchmark-execution]: No type change needed in runs.ts: Run['status'] already includes 'error' in the union type
- [Phase 04-benchmark-execution]: _FilteredImageFolder subclass overrides find_classes() to filter annotation dirs from ImageNet class discovery, preventing ImageFolder raising 'Found no valid file' before construction
- [Phase 04-benchmark-execution]: root_path optional query param on list_samples endpoint triggers re-inspection on cache miss after sidecar restart

### Pending Todos

None yet.

### Blockers/Concerns

- [Phase 1 - RESOLVED]: Rust toolchain confirmed working — cargo check passes as of 01-05 execution
- [Phase 1 - RESOLVED]: Tauri v2 sidecar API confirmed working — tauri-plugin-shell v2 API verified functional during 01-05
- [Phase 2 - RESOLVED]: HuggingFace hf_hub_download API verified working in 02-04
- [Phase 4 - RESOLVED]: react-konva React 19 compatibility verified — react-konva@18.2.14 works correctly with the project's React setup; no issues encountered
- [Phase 8]: Verify ONNX Runtime quantization Python API (`onnxruntime.quantization`) against current docs — API has evolved

## Session Continuity

Last session: 2026-02-25
Stopped at: Completed 04-07-PLAN.md (inference sub-bugs fixed: cache import, ImageFolder annotation dir crash, samples cache-miss 422)
Resume file: .planning/ (Phase 04 fully complete with all gap closures — advance to next phase)
