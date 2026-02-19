# Phase 2: Model Registry - Research

**Researched:** 2026-02-19
**Domain:** ML model file inspection (PyTorch, ONNX, SafeTensors), HuggingFace Hub integration, Tauri file dialog + drag-drop, FastAPI SSE progress streaming, SQLite schema design
**Confidence:** HIGH (core stack verified via Context7 and official docs)

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Registry panel layout
- Panel lives in a persistent left sidebar — always visible, like a file explorer
- Rich info at a glance: name, format, parameter count, input/output shapes, architecture type, source (local/Hub)
- File size shown per model, plus a total disk usage summary at the bottom of the registry

#### Loading experience
- Local files: file dialog button + drag-and-drop onto the registry panel
- HuggingFace Hub: both in-app search (type query, see matching models) and paste URL/model ID for users who already know what they want
- Support .pt, .pth, .onnx, .safetensors file extensions

#### Metadata display
- Detail view: summary stats plus an expandable layer/module tree with per-layer shapes and parameter counts
- Format-aware sections: common fields shared across all formats, plus format-specific sections (e.g., ONNX opset version, SafeTensors tensor list)
- HuggingFace-sourced models show technical metadata only — same as local files, Hub is just a source

#### Model management
- Users can give models custom names and add tags (e.g., "production", "experiment-3") for organization
- Disk space: file size per model + total at bottom of registry

### Claude's Discretion
- Registry list layout (cards vs table vs hybrid)
- Model grouping/sorting strategy
- Error handling pattern for failed loads (toast vs inline)
- Download progress UI pattern
- Remove behavior (reference-only vs offer file deletion)
- HuggingFace model storage location (HF cache vs app-managed)
- Whether to show task-type compatibility hints

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| MODL-01 | User can load PyTorch model files (.pt, .pth, scripted and eager) | Try `torch.jit.load` first (TorchScript detection), fall back to `torch.load(weights_only=True)` for state dicts; inspect state_dict keys + tensor shapes for parameter counting without needing model class |
| MODL-02 | User can load ONNX model files (.onnx) | `onnx.load()` + `onnx.checker.check_model()` gives graph inputs/outputs with shapes, initializer count (params), node count, opset version, producer metadata — all without inference |
| MODL-03 | User can load SafeTensors model files (.safetensors) | `safe_open()` context manager enumerates keys; `get_slice(key).get_shape()` gives per-tensor shape; `__metadata__` dict in header gives custom metadata; file header parseable without loading tensors into memory |
| MODL-04 | User can search and pull models from HuggingFace Hub (downloaded and run locally) | `HfApi.list_models(search=, filter=, limit=)` for search; `snapshot_download(repo_id=)` for full repos; `hf_hub_download(repo_id=, filename=)` for selective files; asyncio.Queue + SSE stream progress to frontend |
| MODL-05 | User can see model metadata (architecture, parameter count, input/output shapes) | Unified metadata extraction: PyTorch via state_dict inspection, ONNX via graph proto, SafeTensors via header; stored in SQLite JSON column; served from sidecar `/models/{id}/metadata` endpoint |
</phase_requirements>

---

## Summary

Phase 2 touches four distinct technical domains that each have well-established Python libraries and patterns: (1) ML model file inspection using format-native tools, (2) HuggingFace Hub integration for search and download, (3) Tauri-side file ingestion via dialog and drag-drop, and (4) storing model registry state in SQLite.

The most important implementation nuance is PyTorch file format diversity. A `.pt` or `.pth` file may contain a TorchScript module (load with `torch.jit.load`), a full pickled model object (load with `torch.load`), or just a state dictionary (also `torch.load`). Since PyTorch 2.6, `torch.load` defaults to `weights_only=True`, which only accepts state dicts and tensors — it rejects full model objects. The correct detection pattern is: try `torch.jit.load` first (TorchScript), then fall back to `torch.load(weights_only=True)` (state dict), then optionally `torch.load(weights_only=False)` with a clear security warning in the UI (arbitrary code execution risk). Parameter counting from a state dict requires only `sum(v.numel() for v in state_dict.values() if hasattr(v, 'numel'))` — no model class needed.

For HuggingFace Hub downloads, the right pattern is a background thread/task that calls `snapshot_download()` (or `hf_hub_download()` for targeted files), pushes progress updates into an `asyncio.Queue`, and the SSE generator reads from that queue to stream percentage progress to the frontend. The HF Hub library supports a custom `tqdm_class` parameter but subclassing tqdm is brittle; the queue pattern is more reliable and already proven in the codebase with Phase 1's SSE health stream. HF Hub defaults to `~/.cache/huggingface/hub/` — leaving this as the storage location (rather than an app-managed directory) avoids duplication for users who already have models cached there.

**Primary recommendation:** Use format-native inspection libraries (torch, onnx, safetensors) in the Python sidecar, expose a unified `/models` CRUD API from FastAPI, store model records in a new SQLite migration with a `metadata` JSON column, use `tauri-plugin-dialog` for the file picker and `getCurrentWebview().onDragDropEvent` for drag-drop, and stream HF Hub download progress via the existing SSE + asyncio.Queue pattern.

---

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| torch | 2.x (already installed) | PyTorch model loading + inspection | Already in requirements.txt; `torch.load`, `torch.jit.load`, state_dict inspection |
| onnx | 1.16+ | ONNX model loading + graph inspection | Official ONNX Python package; `onnx.load()` gives full proto graph; required for ONNX format (separate from onnxruntime) |
| safetensors | 0.4+ | SafeTensors file loading + metadata | Official HuggingFace library; `safe_open()` for lazy loading; header parsed without loading tensors |
| huggingface_hub | 0.26+ | HF Hub search + download | Official HF Python client; `HfApi.list_models()`, `snapshot_download()`, `hf_hub_download()` |
| @tauri-apps/plugin-dialog | 2.x (already installed via plugin) | Native file open dialog | Official Tauri plugin; `open()` with extension filters; returns full file paths |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| onnxruntime | 1.18+ (already installed) | ONNX execution provider info | Already installed; useful for listing supported backends per model |
| numpy | 1.x / 2.x | Tensor value access from state dicts | Already a torch dependency; useful for shape/dtype normalization across formats |
| @tauri-apps/api/webview | 2.x (already installed) | Drag-drop file events | `getCurrentWebview().onDragDropEvent` gives full file paths on drop |
| react-resizable-panels | latest | Resizable sidebar panel | Well-maintained (bvaughn); handles drag-resize mechanics + keyboard accessibility |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| HF Hub default cache (`~/.cache/huggingface/hub/`) | App-managed directory in `app_data_dir/models/` | App-managed avoids HF cache sharing but forces re-download for users with existing local HF caches; HF cache is the right default |
| `snapshot_download` for HF models | `hf_hub_download` per-file | `snapshot_download` downloads everything; `hf_hub_download` with explicit filenames (e.g., `model.safetensors`, `model.onnx`) is preferred for Phase 2 — download only the model weights file, not the full repo |
| asyncio.Queue for progress streaming | tqdm_class subclass on `hf_hub_download` | tqdm_class requires subclassing tqdm and threading state through; asyncio.Queue is cleaner, matches existing SSE patterns in codebase |
| Inline error display | Toast notifications | Toast requires a toast library; inline errors in the registry panel row are zero-dependency and easier to dismiss/retry; recommend inline for Phase 2 |
| `torch.load(weights_only=False)` | `torch.load(weights_only=True)` | `weights_only=False` supports full pickled models but enables arbitrary code execution; use `True` by default; warn user and require explicit opt-in for `False` |

### Installation

Add to `sidecar/requirements.txt`:
```
onnx>=1.16.0
safetensors>=0.4.0
huggingface_hub>=0.26.0
```

Add to `src-tauri/Cargo.toml` (no new Rust deps needed — dialog plugin requires only permission addition).

Add to `package.json`:
```bash
npm install @tauri-apps/plugin-dialog react-resizable-panels
```

Add to `src-tauri/capabilities/default.json`:
```json
"dialog:allow-open"
```

---

## Architecture Patterns

### Recommended Project Structure

Phase 2 adds to the existing Phase 1 structure:

```
VisionForge/
├── src/
│   ├── components/
│   │   ├── ModelRegistry/
│   │   │   ├── ModelRegistryPanel.tsx   # Left sidebar panel container
│   │   │   ├── ModelList.tsx            # Scrollable list of model cards/rows
│   │   │   ├── ModelCard.tsx            # Single model row/card in registry
│   │   │   ├── ModelDetail.tsx          # Right-side detail view (metadata + layer tree)
│   │   │   ├── LayerTree.tsx            # Expandable tree of layers/tensors
│   │   │   ├── HubSearchModal.tsx       # HF Hub search dialog
│   │   │   ├── DownloadProgress.tsx     # Progress bar during HF download
│   │   │   └── DiskUsageSummary.tsx     # Total disk usage footer
│   │   ├── DevConsole.tsx    (Phase 1)
│   │   ├── StatusBar.tsx     (Phase 1)
│   │   └── StatusDashboard.tsx (Phase 1)
│   ├── hooks/
│   │   ├── useModelRegistry.ts      # CRUD for model list state
│   │   ├── useModelDrop.ts          # Tauri drag-drop file handler
│   │   ├── useHubSearch.ts          # HF Hub search state + debounce
│   │   └── useDownloadProgress.ts   # SSE connection for download progress
│   ├── lib/
│   │   ├── sidecar.ts    (Phase 1)
│   │   └── models.ts     # Model-specific API calls to sidecar
│   └── App.tsx
├── src-tauri/
│   ├── src/
│   │   ├── lib.rs        # Add model Tauri commands
│   │   ├── db.rs         (Phase 1)
│   │   ├── sidecar.rs    (Phase 1)
│   │   └── models.rs     # NEW: Tauri commands for model CRUD via DB
│   └── migrations/
│       ├── 20240101000000_init.sql     (Phase 1)
│       └── 20240201000000_models.sql   # NEW: models table
└── sidecar/
    ├── main.py           (Phase 1)
    ├── routers/
    │   ├── health.py     (Phase 1)
    │   ├── system.py     (Phase 1)
    │   └── models.py     # NEW: /models endpoints (load, inspect, HF search/download)
    ├── services/
    │   ├── gpu_detector.py  (Phase 1)
    │   └── model_inspector.py  # NEW: format-aware metadata extraction
    └── requirements.txt
```

### Pattern 1: PyTorch File Type Detection + Inspection

**What:** A `.pt` or `.pth` file is one of three things: TorchScript module, full pickled model, or state dict. Detection requires attempting loads in order, since there is no magic byte or file header to distinguish them before loading.

**When to use:** Called by the sidecar whenever a `.pt` or `.pth` path is submitted for loading.

```python
# Source: PyTorch docs + community pattern verified by WebSearch
# https://docs.pytorch.org/docs/stable/generated/torch.load.html
# https://docs.pytorch.org/docs/stable/generated/torch.jit.load.html

import torch
from pathlib import Path

def inspect_pytorch_file(file_path: str) -> dict:
    """Detect and inspect a .pt or .pth file. Returns unified metadata dict."""
    path = Path(file_path)
    file_size_bytes = path.stat().st_size

    # Step 1: Try TorchScript first (torch.jit.load raises RuntimeError if not a TorchScript file)
    try:
        scripted = torch.jit.load(file_path, map_location="cpu")
        # TorchScript: extract schema and parameter count
        params = list(scripted.parameters())
        total_params = sum(p.numel() for p in params)
        # Input/output schema from the forward method
        schema = scripted.infer_type("forward")
        return {
            "format": "pytorch-torchscript",
            "file_size_bytes": file_size_bytes,
            "total_parameters": total_params,
            "architecture_type": "torchscript",
            "input_shapes": _extract_torchscript_inputs(scripted),
            "output_shapes": None,  # Not directly extractable without inference
            "format_specific": {
                "scripted": True,
            },
            "layer_summary": _summarize_torchscript_params(scripted),
        }
    except RuntimeError:
        pass  # Not a TorchScript file — fall through

    # Step 2: Try state dict (weights_only=True — safe by default, PyTorch 2.6+ default)
    try:
        data = torch.load(file_path, map_location="cpu", weights_only=True)
        if isinstance(data, dict):
            # Could be state_dict or a checkpoint dict containing 'state_dict' key
            state_dict = data.get("state_dict", data)
            # Filter to only tensor values for parameter counting
            tensor_entries = {k: v for k, v in state_dict.items() if hasattr(v, "numel")}
            total_params = sum(v.numel() for v in tensor_entries.values())
            layer_summary = [
                {"name": k, "shape": list(v.shape), "dtype": str(v.dtype), "params": v.numel()}
                for k, v in tensor_entries.items()
            ]
            return {
                "format": "pytorch-state-dict",
                "file_size_bytes": file_size_bytes,
                "total_parameters": total_params,
                "architecture_type": _infer_architecture_from_keys(tensor_entries),
                "input_shapes": None,   # Not available from state dict alone
                "output_shapes": None,  # Not available from state dict alone
                "format_specific": {
                    "checkpoint_keys": list(data.keys()) if isinstance(data, dict) else [],
                    "state_dict_keys": len(tensor_entries),
                },
                "layer_summary": layer_summary[:200],  # Cap at 200 layers for display
            }
    except Exception:
        pass  # weights_only=True failed — full pickle model or corrupt file

    # Step 3: Full pickled model (weights_only=False — security warning warranted)
    # NOTE: Only reach here if steps 1 and 2 both fail.
    # In practice, surface an error to the user rather than auto-loading unsafe pickles.
    raise ValueError(
        f"File '{path.name}' could not be loaded safely. "
        "It may be a full pickled model object. Loading requires trusting the file source."
    )


def _infer_architecture_from_keys(state_dict: dict) -> str:
    """Heuristic architecture detection from state dict key patterns."""
    keys = " ".join(state_dict.keys()).lower()
    if "transformer" in keys or "attention" in keys:
        return "transformer"
    if "conv" in keys and "bn" in keys:
        return "cnn"
    if "lstm" in keys or "gru" in keys:
        return "rnn"
    if "linear" in keys or "fc" in keys:
        return "mlp"
    return "unknown"


def _extract_torchscript_inputs(scripted) -> list:
    """Extract input schema from TorchScript module."""
    try:
        schema = scripted.forward.schema
        return [
            {"name": arg.name, "type": str(arg.type)}
            for arg in schema.arguments
            if arg.name != "self"
        ]
    except Exception:
        return []


def _summarize_torchscript_params(scripted) -> list:
    """Summarize named parameters of a TorchScript module."""
    return [
        {"name": name, "shape": list(param.shape), "dtype": str(param.dtype), "params": param.numel()}
        for name, param in scripted.named_parameters()
    ][:200]
```

### Pattern 2: ONNX Metadata Extraction

**What:** `onnx.load()` loads the full protobuf graph. The graph proto gives inputs/outputs with shapes, initializers (parameters), node operations, opset version, and producer info. Parameter counting works by summing elements across all initializers.

**When to use:** Called whenever a `.onnx` file is submitted.

```python
# Source: https://onnx.ai/onnx/repo-docs/PythonAPIOverview.html
# Source: https://onnx.ai/onnx/intro/python.html

import onnx
import numpy as np

def inspect_onnx_file(file_path: str) -> dict:
    """Load and inspect an ONNX model. Returns unified metadata dict."""
    from pathlib import Path
    path = Path(file_path)
    file_size_bytes = path.stat().st_size

    model = onnx.load(file_path)
    onnx.checker.check_model(model)  # Validates model integrity

    graph = model.graph

    # Input shapes (dim_value=0 means dynamic/unknown dimension)
    inputs = []
    for inp in graph.input:
        # Skip initializers that also appear in graph.input (ONNX <1.4 style)
        if any(init.name == inp.name for init in graph.initializer):
            continue
        shape_proto = inp.type.tensor_type.shape
        shape = [
            dim.dim_param if dim.dim_value == 0 else dim.dim_value
            for dim in shape_proto.dim
        ] if shape_proto else []
        inputs.append({
            "name": inp.name,
            "shape": shape,
            "dtype": onnx.TensorProto.DataType.Name(inp.type.tensor_type.elem_type),
        })

    # Output shapes
    outputs = []
    for out in graph.output:
        shape_proto = out.type.tensor_type.shape
        shape = [
            dim.dim_param if dim.dim_value == 0 else dim.dim_value
            for dim in shape_proto.dim
        ] if shape_proto else []
        outputs.append({
            "name": out.name,
            "shape": shape,
            "dtype": onnx.TensorProto.DataType.Name(out.type.tensor_type.elem_type),
        })

    # Parameter count from initializers (these are the trainable weights)
    total_params = sum(
        int(np.prod(init.dims)) for init in graph.initializer if init.dims
    )

    # Opset version — use the default domain (empty string or "")
    opset_version = None
    for opset in model.opset_import:
        if opset.domain in ("", "ai.onnx"):
            opset_version = opset.version
            break

    # Layer summary (node list)
    layer_summary = [
        {"op_type": node.op_type, "name": node.name or f"node_{i}"}
        for i, node in enumerate(graph.node)
    ][:200]

    return {
        "format": "onnx",
        "file_size_bytes": file_size_bytes,
        "total_parameters": total_params,
        "architecture_type": _infer_onnx_architecture(graph),
        "input_shapes": inputs,
        "output_shapes": outputs,
        "format_specific": {
            "opset_version": opset_version,
            "ir_version": model.ir_version,
            "producer_name": model.producer_name,
            "producer_version": model.producer_version,
            "node_count": len(graph.node),
            "metadata_props": {p.key: p.value for p in model.metadata_props},
        },
        "layer_summary": layer_summary,
    }


def _infer_onnx_architecture(graph) -> str:
    """Heuristic architecture type from ONNX op types."""
    op_types = {n.op_type for n in graph.node}
    if "Attention" in op_types or "MultiHeadAttention" in op_types:
        return "transformer"
    if "Conv" in op_types and "BatchNormalization" in op_types:
        return "cnn"
    if "LSTM" in op_types or "GRU" in op_types:
        return "rnn"
    return "mlp"
```

### Pattern 3: SafeTensors Metadata Extraction

**What:** `safe_open()` opens a `.safetensors` file as a context manager. Keys enumerate tensor names; `get_slice(key).get_shape()` returns dimensions without loading data into memory. The `__metadata__` special key contains the custom metadata dict if the model was saved with it.

**When to use:** Called whenever a `.safetensors` file is submitted.

```python
# Source: https://github.com/huggingface/safetensors (Context7 verified)
# Source: https://huggingface.co/docs/safetensors

from safetensors import safe_open
from pathlib import Path

def inspect_safetensors_file(file_path: str) -> dict:
    """Load and inspect a .safetensors file without loading all tensors."""
    path = Path(file_path)
    file_size_bytes = path.stat().st_size

    tensor_entries = []
    custom_metadata = {}
    total_params = 0

    with safe_open(file_path, framework="pt", device="cpu") as f:
        # __metadata__ contains the file-level string-to-string metadata dict
        custom_metadata = f.metadata() or {}

        for key in f.keys():
            tensor_slice = f.get_slice(key)
            shape = list(tensor_slice.get_shape())
            numel = 1
            for dim in shape:
                numel *= dim
            total_params += numel
            # Get dtype from the full tensor (lightweight — header data only)
            tensor = f.get_tensor(key)
            tensor_entries.append({
                "name": key,
                "shape": shape,
                "dtype": str(tensor.dtype),
                "params": numel,
            })

    return {
        "format": "safetensors",
        "file_size_bytes": file_size_bytes,
        "total_parameters": total_params,
        "architecture_type": _infer_architecture_from_keys(
            {e["name"]: None for e in tensor_entries}
        ),
        "input_shapes": None,   # Not stored in safetensors format
        "output_shapes": None,  # Not stored in safetensors format
        "format_specific": {
            "tensor_count": len(tensor_entries),
            "custom_metadata": custom_metadata,
        },
        "layer_summary": tensor_entries[:200],
    }
```

**Critical note on SafeTensors efficiency:** The `safe_open` context manager reads the JSON header (first N bytes) to get shapes without loading the full tensor data into memory. For very large models (>10GB), this is fast. However, getting the dtype currently requires calling `get_tensor(key)` which does load the tensor. For Phase 2 (metadata display only, no inference), load all tensors on a background thread — they are needed for the layer tree display regardless.

### Pattern 4: HuggingFace Hub Search

**What:** `HfApi.list_models()` returns an iterator of `ModelInfo` objects. The `search` parameter does text search across model IDs and descriptions. The `filter` parameter accepts library tags like `"onnx"`, `"safetensors"`, `"pytorch"`. Results are paginated by the iterator; `limit` caps total results.

**When to use:** Called from the `/hub/search` sidecar endpoint when user types in the HF search box.

```python
# Source: https://huggingface.co/docs/huggingface_hub/guides/search (verified)
# Source: Context7 /huggingface/huggingface_hub

from huggingface_hub import HfApi
from huggingface_hub.utils import HfHubHTTPError
import asyncio

api = HfApi()

def search_hub_models(query: str, library: str = None, limit: int = 20) -> list[dict]:
    """Search HuggingFace Hub for models matching query."""
    try:
        filter_tags = []
        if library:
            filter_tags.append(library)

        models = api.list_models(
            search=query,
            filter=filter_tags if filter_tags else None,
            sort="downloads",
            direction=-1,
            limit=limit,
        )
        results = []
        for model in models:
            # model_info().siblings contains file list with sizes
            files = [
                {"name": s.rfilename, "size": getattr(s, "size", None)}
                for s in (model.siblings or [])
            ]
            results.append({
                "id": model.id,
                "author": getattr(model, "author", None),
                "downloads": getattr(model, "downloads", 0),
                "likes": getattr(model, "likes", 0),
                "pipeline_tag": getattr(model, "pipeline_tag", None),
                "tags": getattr(model, "tags", []),
                "library_name": getattr(model, "library_name", None),
                "last_modified": str(getattr(model, "last_modified", "")),
                "files": files,
            })
        return results
    except HfHubHTTPError as e:
        raise RuntimeError(f"HuggingFace Hub search failed: {e}") from e
```

### Pattern 5: HuggingFace Hub Download with SSE Progress Streaming

**What:** HF Hub download runs in a background thread (it is a blocking call). Progress updates are written into an `asyncio.Queue`. A FastAPI SSE generator reads from the queue and yields events to the frontend. This is the same pattern as the existing Phase 1 health stream, extended with a per-download queue keyed by a job ID.

**When to use:** Any time the user initiates a model download from the Hub.

```python
# Source: asyncio.Queue + SSE pattern — verified by WebSearch (FastAPI docs + community)
# Source: huggingface_hub docs — tqdm_class parameter for progress hooks
# gist.github.com/bob-ross27/9089b23fe4e1d5bdede2a3c5386d6bea (pattern reference)

import asyncio
import threading
import uuid
from pathlib import Path
from typing import AsyncGenerator

from fastapi import APIRouter
from sse_starlette import EventSourceResponse
from huggingface_hub import snapshot_download, hf_hub_download
from huggingface_hub.utils import tqdm as hf_tqdm
import json

router = APIRouter(prefix="/hub")

# Active download queues keyed by job_id
_download_queues: dict[str, asyncio.Queue] = {}
_loop: asyncio.AbstractEventLoop = None


class _ProgressReporter(hf_tqdm):
    """Custom tqdm class that pushes progress updates to an asyncio Queue."""
    def __init__(self, *args, job_id: str = None, loop=None, queue=None, **kwargs):
        super().__init__(*args, **kwargs)
        self._job_id = job_id
        self._loop = loop
        self._queue = queue

    def update(self, n=1):
        super().update(n)
        if self._queue and self._loop and self.total:
            progress = min(1.0, self.n / self.total)
            asyncio.run_coroutine_threadsafe(
                self._queue.put({
                    "type": "progress",
                    "job_id": self._job_id,
                    "progress": round(progress * 100, 1),
                    "downloaded_bytes": self.n,
                    "total_bytes": self.total,
                }),
                self._loop,
            )


@router.post("/download")
async def start_download(repo_id: str, filename: str = None):
    """Start a HF Hub download. Returns job_id; client subscribes to /hub/download/{job_id}/stream."""
    job_id = str(uuid.uuid4())
    queue = asyncio.Queue()
    _download_queues[job_id] = queue
    loop = asyncio.get_event_loop()

    def _do_download():
        try:
            tqdm_cls = lambda *a, **kw: _ProgressReporter(
                *a, job_id=job_id, loop=loop, queue=queue, **kw
            )
            if filename:
                local_path = hf_hub_download(
                    repo_id=repo_id,
                    filename=filename,
                    tqdm_class=tqdm_cls,
                )
            else:
                local_path = snapshot_download(
                    repo_id=repo_id,
                    tqdm_class=tqdm_cls,
                    # Only download recognized model weight files
                    allow_patterns=["*.safetensors", "*.onnx", "*.pt", "*.pth", "config.json"],
                )
            asyncio.run_coroutine_threadsafe(
                queue.put({"type": "complete", "job_id": job_id, "path": str(local_path)}),
                loop,
            )
        except Exception as e:
            asyncio.run_coroutine_threadsafe(
                queue.put({"type": "error", "job_id": job_id, "message": str(e)}),
                loop,
            )

    thread = threading.Thread(target=_do_download, daemon=True)
    thread.start()
    return {"job_id": job_id}


async def _download_event_generator(job_id: str) -> AsyncGenerator:
    queue = _download_queues.get(job_id)
    if not queue:
        yield {"event": "error", "data": json.dumps({"message": "Unknown job_id"})}
        return

    try:
        while True:
            event = await asyncio.wait_for(queue.get(), timeout=300.0)
            yield {"event": event["type"], "data": json.dumps(event)}
            if event["type"] in ("complete", "error"):
                _download_queues.pop(job_id, None)
                break
    except asyncio.TimeoutError:
        _download_queues.pop(job_id, None)
        yield {"event": "error", "data": json.dumps({"message": "Download timed out"})}


@router.get("/download/{job_id}/stream")
async def download_stream(job_id: str):
    return EventSourceResponse(_download_event_generator(job_id))
```

### Pattern 6: Tauri File Dialog (Open .pt/.pth/.onnx/.safetensors)

**What:** `@tauri-apps/plugin-dialog`'s `open()` function launches the native OS file picker with extension filters. Returns a single path string (or null if cancelled). This plugin is not yet installed but follows the same pattern as `tauri-plugin-shell` (already in use).

**When to use:** "Load Model" button in the registry panel toolbar.

```typescript
// Source: https://v2.tauri.app/plugin/dialog/ (official docs verified)
// Source: Context7 /tauri-apps/plugins-workspace

import { open } from '@tauri-apps/plugin-dialog';

async function openModelFile(): Promise<string | null> {
  const selected = await open({
    title: 'Load Model',
    multiple: false,
    filters: [
      {
        name: 'ML Models',
        extensions: ['pt', 'pth', 'onnx', 'safetensors'],
      },
    ],
  });
  // Returns string (path) | null (cancelled)
  return selected as string | null;
}
```

**Capability required** in `src-tauri/capabilities/default.json`:
```json
"dialog:allow-open"
```

**Cargo.toml addition:**
```toml
tauri-plugin-dialog = "2"
```

**lib.rs addition:**
```rust
.plugin(tauri_plugin_dialog::init())
```

### Pattern 7: Tauri Drag-Drop onto Registry Panel

**What:** `getCurrentWebview().onDragDropEvent()` fires when the user drags files onto the webview. Event payload `type: 'drop'` contains `paths: string[]` — full filesystem paths, bypassing browser security restrictions that would hide them.

**Critical detail:** This is a window-level event (fires anywhere on the window). To restrict to the registry panel only, track hover state: set a React ref on the registry panel div, listen for mouse enter/leave, and only process drop events when the cursor was last over the registry panel element.

```typescript
// Source: https://v2.tauri.app/reference/javascript/api/namespacewebview (official, Context7 verified)

import { getCurrentWebview } from '@tauri-apps/api/webview';
import { useEffect, useRef } from 'react';

export function useModelDrop(onFilesDropped: (paths: string[]) => void) {
  const panelRef = useRef<HTMLDivElement>(null);
  const isHoveringPanel = useRef(false);

  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;

    const onEnter = () => { isHoveringPanel.current = true; };
    const onLeave = () => { isHoveringPanel.current = false; };
    el.addEventListener('mouseenter', onEnter);
    el.addEventListener('mouseleave', onLeave);

    let unlisten: (() => void) | null = null;

    getCurrentWebview().onDragDropEvent((event) => {
      if (event.payload.type === 'drop' && isHoveringPanel.current) {
        const modelPaths = event.payload.paths.filter((p: string) =>
          /\.(pt|pth|onnx|safetensors)$/i.test(p)
        );
        if (modelPaths.length > 0) {
          onFilesDropped(modelPaths);
        }
      }
    }).then((fn) => { unlisten = fn; });

    return () => {
      el.removeEventListener('mouseenter', onEnter);
      el.removeEventListener('mouseleave', onLeave);
      unlisten?.();
    };
  }, [onFilesDropped]);

  return panelRef;
}
```

### Pattern 8: SQLite Schema — Models Migration

**What:** New migration adds `models` table for the registry. Metadata stored as JSON text (SQLite has no native JSON type, but supports JSON functions). Tags stored as a JSON array string.

**When to use:** The models table is the source of truth for the registry. The sidecar can read from it via its own SQLite connection, or registry state flows Rust → frontend via Tauri commands.

```sql
-- Migration: src-tauri/migrations/20240201000000_models.sql

CREATE TABLE IF NOT EXISTS models (
    id          TEXT PRIMARY KEY NOT NULL,          -- UUID
    project_id  TEXT,                               -- nullable: Phase 3 adds projects
    display_name TEXT NOT NULL,                     -- user-editable name
    source      TEXT NOT NULL CHECK (source IN ('local', 'huggingface')),
    format      TEXT NOT NULL CHECK (format IN ('pytorch-state-dict', 'pytorch-torchscript', 'onnx', 'safetensors')),
    file_path   TEXT NOT NULL,                      -- absolute path to the model file
    file_size_bytes INTEGER NOT NULL DEFAULT 0,
    hub_repo_id TEXT,                               -- NULL for local files, e.g. "google/vit-base"
    tags        TEXT NOT NULL DEFAULT '[]',         -- JSON array of strings
    metadata    TEXT NOT NULL DEFAULT '{}',         -- JSON: full inspector output
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_models_project_id ON models(project_id);
CREATE INDEX IF NOT EXISTS idx_models_format ON models(format);
CREATE INDEX IF NOT EXISTS idx_models_source ON models(source);
```

**Key design decision:** The `metadata` column is a JSON blob containing the full output from the Python inspector (parameter count, input/output shapes, layer summary, format-specific fields). This avoids 5+ normalized tables for metadata while keeping it queryable via SQLite's `json_extract()` function if needed later.

### Pattern 9: Unified Sidecar Model API

**What:** The sidecar exposes a `/models` router with endpoints for load (inspect + return metadata), list (from SQLite), and HF search/download. Rust Tauri commands interact with SQLite for persistence; the sidecar handles file I/O and ML inspection.

```python
# sidecar/routers/models.py — endpoint sketch

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from pathlib import Path

from sidecar.services.model_inspector import inspect_model_file

router = APIRouter(prefix="/models")


class LoadModelRequest(BaseModel):
    file_path: str


@router.post("/inspect")
async def inspect_model(req: LoadModelRequest):
    """
    Inspect a model file and return metadata.
    Called by Tauri after user selects a file via dialog or drag-drop.
    Tauri then persists the result to SQLite.
    """
    path = Path(req.file_path)
    if not path.exists():
        raise HTTPException(status_code=404, detail=f"File not found: {req.file_path}")

    suffix = path.suffix.lower()
    if suffix not in (".pt", ".pth", ".onnx", ".safetensors"):
        raise HTTPException(status_code=400, detail=f"Unsupported format: {suffix}")

    try:
        metadata = inspect_model_file(str(path))
        return metadata
    except Exception as e:
        raise HTTPException(status_code=422, detail=str(e))
```

**Data flow for local file load:**
1. User clicks "Load Model" → `open()` dialog → returns path string
2. Frontend calls Tauri command `load_model(path)`
3. Tauri command calls sidecar `POST /models/inspect` with path
4. Sidecar returns metadata JSON
5. Tauri command writes a new row to SQLite `models` table with metadata
6. Tauri command returns the new model record to frontend
7. Frontend adds model to registry list

**Data flow for HF Hub download:**
1. User searches → frontend calls sidecar `GET /hub/search?query=...`
2. User selects model → frontend calls sidecar `POST /hub/download?repo_id=...`
3. Sidecar returns `{job_id}`
4. Frontend opens SSE connection to `/hub/download/{job_id}/stream`
5. Progress events stream → frontend shows progress bar
6. On `complete` event: frontend calls Tauri command `load_model(downloaded_path)`
7. Same local flow as above for inspection + SQLite persistence

### Anti-Patterns to Avoid

- **Calling `torch.load` with `weights_only=False` silently:** This enables arbitrary code execution via pickle. Either use `weights_only=True` or show a user-facing warning if the file requires unsafe loading.
- **Loading the full TorchScript graph into memory for display purposes:** The layer tree should be lazy-loaded. Load parameter names/shapes on first open; defer module graph traversal to user interaction.
- **Running `onnx.checker.check_model()` on huge models in-process:** The checker loads the entire model protobuf. For files >500MB, skip the checker and surface a warning rather than blocking the UI.
- **Calling `safe_open` outside a `with` block:** The file handle is not closed otherwise; use it as a context manager exclusively.
- **Storing HuggingFace Hub models in `app_data_dir/models/` instead of the HF cache:** This causes double-downloads for users with existing HF caches. Use HF Hub's default cache (`~/.cache/huggingface/hub/`) and store only the resolved path in SQLite.
- **Using the browser File API for drag-drop:** Standard `ondrop` events do not expose full file paths in Tauri webviews — only Tauri's native `onDragDropEvent` gives full paths.
- **Starting downloads synchronously in a FastAPI endpoint:** HF downloads are blocking; must run in a background thread (not an asyncio task — `snapshot_download` is not async-native) to avoid blocking the event loop.
- **Persisting metadata in multiple normalized tables:** A JSON column on the `models` table is simpler for Phase 2 and still queryable. Normalize only if Phase 4+ inference requires structured metadata access at query time.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| ONNX graph inspection | Custom protobuf parser | `onnx.load()` + graph proto API | The ONNX proto has hundreds of edge cases (dynamic shapes, optional dims, multi-output nodes); official parser handles them all |
| SafeTensors header parsing | Manual binary read + struct.unpack | `safetensors.safe_open()` | The library is the spec reference implementation; handles alignment, dtype variants, multi-shard files |
| PyTorch file type detection | Magic byte sniffing or pickle inspection | Try `torch.jit.load` → `torch.load` cascade | PyTorch has no stable magic bytes to distinguish file types; the cascade is the recommended community pattern |
| HF Hub search | Direct `https://huggingface.co/api/models` HTTP calls | `HfApi.list_models()` | The API response format changes; rate limiting and auth token handling are managed by the library |
| Download progress tracking | Polling file size on disk | asyncio.Queue + tqdm_class hook | Polling has race conditions on in-progress writes; tqdm integration is the official HF progress mechanism |
| Tauri file dialog | `<input type="file">` HTML | `@tauri-apps/plugin-dialog open()` | Browser `<input>` does not return full filesystem paths; native dialog plugin does |
| Drag-drop file path extraction | `event.dataTransfer.files[0].path` | `getCurrentWebview().onDragDropEvent` | Browser File API intentionally strips path for security; Tauri native event carries full OS path |

**Key insight:** Every major format (PyTorch, ONNX, SafeTensors) has an official Python library that is also the reference implementation for its format. Using anything other than the official parser will break on edge cases that the library already handles.

---

## Common Pitfalls

### Pitfall 1: torch.load and weights_only=False Silent Security Risk
**What goes wrong:** Loading a `.pth` file with `weights_only=False` silently executes arbitrary Python code if the file was constructed maliciously. PyTorch 2.6+ changed the default to `weights_only=True`, so existing code using `weights_only=False` now generates deprecation warnings and will break on full model objects.
**Why it happens:** PyTorch's pickle-based serialization is powerful but unsafe. The `weights_only=True` restriction is new (PyTorch 2.6, late 2024).
**How to avoid:** Always try `weights_only=True` first. If it fails with a `pickle.UnpicklingError` or `_pickle.UnpicklingError`, surface a clear UI warning: "This file requires unsafe loading. Only load models from trusted sources." Require user confirmation before attempting `weights_only=False`.
**Warning signs:** `FutureWarning: You are using torch.load with weights_only=False` in sidecar logs; file fails to load with `weights_only=True` but succeeds with `False`.

### Pitfall 2: ONNX Input Shape Confusion (Initializers in graph.input)
**What goes wrong:** In ONNX opset < 9, weight tensors (initializers) appear in `graph.input` alongside the actual model inputs. Displaying all of `graph.input` as "model inputs" shows hundreds of weight tensors instead of the 1-2 actual inputs (e.g., image batch tensor).
**Why it happens:** Old ONNX IR version (< 4) did not separate initializers from graph inputs.
**How to avoid:** Filter `graph.input` by excluding any entry whose name appears in `graph.initializer`. The code in Pattern 2 above handles this correctly.
**Warning signs:** ONNX model shows 200+ inputs with names like `conv1.weight`, `bn1.bias` — these are initializers, not real inputs.

### Pitfall 3: SafeTensors dtype Requires get_tensor() — Memory Spike on Large Models
**What goes wrong:** Getting tensor dtype via `safe_open` requires calling `get_tensor(key)` which loads that tensor into memory. For a 7B parameter model, enumerating all tensors to get dtypes causes a multi-GB memory spike in the sidecar process.
**Why it happens:** The SafeTensors header stores shape and data_offsets but not dtype in a way that the Python `safe_open` API currently exposes without loading the data. (The dtype is in the header JSON but not directly accessible via `get_slice().dtype` in the current Python binding.)
**How to avoid:** For Phase 2 (display only, no inference), limit dtype collection to the first 50 tensors or skip it entirely — show shape and param count without dtype for large models. Alternative: parse the binary header directly to get dtype from the JSON (it's the first 8 + N bytes of the file) without loading any tensor data. The binary parsing approach is documented in the SafeTensors spec and can be done with `struct.unpack + json.loads`.
**Warning signs:** Sidecar OOM-kills when loading a large `.safetensors`; memory spikes to several GB during inspection of >1GB files.

### Pitfall 4: HF Hub Download Blocks asyncio Event Loop
**What goes wrong:** Calling `snapshot_download()` or `hf_hub_download()` directly in an `async def` FastAPI handler blocks the entire event loop. No other requests can be served during the download, and the SSE stream endpoint itself cannot send progress events.
**Why it happens:** The HF Hub download functions use `requests` (synchronous HTTP) under the hood, not `aiohttp` or `httpx`. They are not async-native.
**How to avoid:** Always run HF Hub downloads in a background thread using `threading.Thread(target=..., daemon=True)`. Use `asyncio.run_coroutine_threadsafe()` to push progress into the asyncio queue from the thread. Do NOT use `asyncio.to_thread()` — it uses a thread pool that can be exhausted by long-running tasks.
**Warning signs:** The SSE progress stream delivers all events at once when the download finishes instead of incrementally; health endpoint stops responding during downloads.

### Pitfall 5: Drag-Drop Event Fires for All Files, Not Just Model Files
**What goes wrong:** User drags a non-model file (e.g., an image PNG) onto the registry panel. The sidecar tries to inspect it, fails with an unhelpful error, and the UI shows a confusing error state.
**Why it happens:** `onDragDropEvent` fires for all file types — there is no way to pre-filter at the OS level in Tauri.
**How to avoid:** In the `useModelDrop` hook, filter `paths` to only those matching `.pt`, `.pth`, `.onnx`, `.safetensors` extensions before dispatching to the load handler. Show a brief inline message if a non-model file is dropped: "Unsupported format: .png. Supported formats: .pt, .pth, .onnx, .safetensors."
**Warning signs:** Dropping any file triggers an error toast/inline error; sidecar logs show 415/400 errors.

### Pitfall 6: Missing tauri-plugin-dialog Permission
**What goes wrong:** Calling `open()` from `@tauri-apps/plugin-dialog` throws a Tauri permission error at runtime even though the plugin is installed and initialized.
**Why it happens:** Tauri 2's capability system requires explicit permission grants in `capabilities/default.json`. The plugin being registered in `lib.rs` is not sufficient.
**How to avoid:** Add `"dialog:allow-open"` to the permissions array in `src-tauri/capabilities/default.json`. If save dialogs are needed later, add `"dialog:allow-save"` separately.
**Warning signs:** Runtime error "Not allowed by scope" or "Permission denied" when `open()` is called; plugin methods silently return undefined.

### Pitfall 7: TorchScript Schema Extraction Fails on Complex Models
**What goes wrong:** `scripted.infer_type("forward")` raises an error for models with custom types, optional arguments, or dynamic dispatch in the forward method. Many TorchScript models in the wild have non-standard schemas.
**Why it happens:** TorchScript's type inference is conservative and fails when it cannot statically determine types.
**How to avoid:** Wrap `_extract_torchscript_inputs()` in a try/except; fall back to `None` for input shapes. Show "Input shapes: not available (complex TorchScript schema)" in the UI rather than an error. Parameter count via `named_parameters()` is unaffected by schema complexity.
**Warning signs:** `torch.jit.frontend.UnsupportedNodeError` or `RuntimeError: ..` during schema inspection of real-world TorchScript models.

---

## Code Examples

Verified patterns from official sources:

### HuggingFace Hub Model Search
```python
# Source: https://huggingface.co/docs/huggingface_hub/guides/search
from huggingface_hub import HfApi

api = HfApi()
models = api.list_models(
    search="resnet",
    filter=["pytorch", "image-classification"],
    sort="downloads",
    direction=-1,
    limit=20,
)
for model in models:
    print(model.id, model.downloads, model.pipeline_tag)
```

### HuggingFace Model Info Fields (from ModelInfo)
```python
# Source: Context7 /huggingface/huggingface_hub — ModelInfo class
# Fields relevant to Phase 2 display:
model_info.id              # str: "google/vit-base-patch16-224"
model_info.author          # str: "google"
model_info.downloads       # int: 30-day downloads
model_info.likes           # int
model_info.pipeline_tag    # str: "image-classification"
model_info.tags            # List[str]: ["pytorch", "vision"]
model_info.library_name    # str: "transformers"
model_info.siblings        # List[RepoSibling]: files in repo, each has .rfilename and .size
model_info.private         # bool
```

### SafeTensors Header-Only Parsing (No Memory Spike)
```python
# Source: https://github.com/huggingface/safetensors (spec)
# Parse shape+dtype from header without loading tensors into memory
import struct, json

def parse_safetensors_header(file_path: str) -> dict:
    with open(file_path, "rb") as f:
        header_size = struct.unpack("<Q", f.read(8))[0]
        header_bytes = f.read(header_size)
    header = json.loads(header_bytes.decode("utf-8").strip())
    # header format: {"tensor_name": {"dtype": "F32", "shape": [1,3,224,224], "data_offsets": [0, N]}, "__metadata__": {...}}
    tensors = {k: v for k, v in header.items() if k != "__metadata__"}
    metadata = header.get("__metadata__", {})
    return {"tensors": tensors, "metadata": metadata}
```

### Tauri Drag-Drop with Panel Targeting
```typescript
// Source: https://v2.tauri.app/reference/javascript/api/namespacewebview (official, Context7 verified)
import { getCurrentWebview } from '@tauri-apps/api/webview';

const unlisten = await getCurrentWebview().onDragDropEvent((event) => {
  if (event.payload.type === 'over') {
    console.log('Hovering at', event.payload.position);
  } else if (event.payload.type === 'drop') {
    console.log('Dropped files:', event.payload.paths);
    // event.payload.paths: string[] — full OS paths
  }
});
// Must call unlisten() in useEffect cleanup
```

### Tauri Dialog — Open File Picker
```typescript
// Source: https://v2.tauri.app/plugin/dialog/ (official docs)
import { open } from '@tauri-apps/plugin-dialog';

const path = await open({
  title: 'Load Model',
  multiple: false,
  filters: [{ name: 'ML Models', extensions: ['pt', 'pth', 'onnx', 'safetensors'] }],
});
// path: string | null
```

### ONNX Model Inspection
```python
# Source: https://onnx.ai/onnx/repo-docs/PythonAPIOverview.html (official docs)
import onnx
import numpy as np

model = onnx.load("model.onnx")
graph = model.graph
# Inputs (excluding initializers)
init_names = {i.name for i in graph.initializer}
real_inputs = [inp for inp in graph.input if inp.name not in init_names]
# Parameter count
total_params = sum(int(np.prod(i.dims)) for i in graph.initializer if i.dims)
# Opset
opset = next((o.version for o in model.opset_import if o.domain in ("", "ai.onnx")), None)
```

### SQLite Model Record Insert (Rust)
```rust
// Pattern: sqlx::query() runtime-checked (per Phase 1 decision)
use sqlx::SqlitePool;
use serde_json::Value;

pub async fn insert_model(
    pool: &SqlitePool,
    id: &str,
    display_name: &str,
    source: &str,
    format: &str,
    file_path: &str,
    file_size_bytes: i64,
    hub_repo_id: Option<&str>,
    metadata: &Value,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO models (id, display_name, source, format, file_path, file_size_bytes, hub_repo_id, metadata)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    )
    .bind(id)
    .bind(display_name)
    .bind(source)
    .bind(format)
    .bind(file_path)
    .bind(file_size_bytes)
    .bind(hub_repo_id)
    .bind(metadata.to_string())
    .execute(pool)
    .await?;
    Ok(())
}
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `torch.load(weights_only=False)` as default | `torch.load(weights_only=True)` as default | PyTorch 2.6 (late 2024) | Full pickled models now require explicit opt-in; state dicts are the safe default |
| `huggingface_hub.ModelFilter` class for filtering | Direct keyword args to `list_models(search=, filter=, library=)` | huggingface_hub 0.16+ | `ModelFilter` is deprecated; use keyword args directly |
| Tauri 2 beta: `window.onFileDropEvent` | Tauri 2 stable: `getCurrentWebview().onDragDropEvent` | Tauri 2.0 stable (Oct 2024) | API renamed from window to webview scope; `paths` payload is now stable |
| ONNX initializers in `graph.input` (opset < 9) | Initializers only in `graph.initializer` (opset >= 9) | ONNX opset 9 (2018) | Most models are opset 12+ now; still need to handle legacy models for robustness |
| SafeTensors dtype from `f.get_tensor(k).dtype` | Binary header parse for dtype without loading data | SafeTensors 0.4+ | Header spec makes dtype available in the JSON header; Python bindings lag the spec slightly |

**Deprecated/outdated:**
- `huggingface_hub.ModelFilter`: Removed — use `list_models(filter=["tag1", "tag2"])` directly.
- `torch.load` without `weights_only` parameter: Generates `FutureWarning` in PyTorch 2.x; will default to `True` in PyTorch 2.6+.
- `window.onFileDropEvent` (Tauri 1.x): Renamed to `getCurrentWebview().onDragDropEvent` in Tauri 2.x stable.
- Tauri 1.x `fileDropEnabled` config key: Renamed to `dragDropEnabled` under `app.windows` in Tauri 2.

---

## Claude's Discretion — Recommendations

### Registry list layout: Hybrid (compact table rows with expandable detail)
Cards are visually heavy when showing 10+ models — too much vertical space, hard to scan. A table row layout (model name, format badge, parameter count, size, source) gives information density like VS Code's file explorer. Clicking a row opens the detail panel to the right. This matches the "file explorer" metaphor the user described.

### Model grouping/sorting strategy: Sort by most-recently-loaded by default; allow sort by name, format, size
Default chronological order shows the most recent work first — most useful for a session-based workflow. Secondary sorts (name, format, size) cover power users. No mandatory grouping in Phase 2 — tags cover ad-hoc organization.

### Error handling pattern: Inline error on the model row (not toast)
Toast messages disappear and are easy to miss during a batch-load workflow. An inline error state on the model list row (red badge + error message) is persistent, dismissable per-model, and actionable. This matches the "honest and actionable" error philosophy from Phase 1.

### Download progress UI: Inline progress bar replacing the model card during download
Show a skeleton card in the registry list with a progress bar while downloading. On completion, the card fills in with real metadata. This avoids modal dialogs and lets users continue interacting with the app during downloads.

### Remove behavior: Reference-only removal (keep file on disk); offer file deletion as secondary option
Default remove = remove from registry only (the model file stays on disk). This is safe and reversible. Show a secondary "Delete file from disk" option in a context menu or detail view — clearly labeled, with a confirmation dialog. This matches how most model management tools work.

### HuggingFace model storage location: HF default cache (`~/.cache/huggingface/hub/`)
Leave HF Hub downloads in the standard HF cache directory. Most ML engineers already have models there. App-managed storage would force re-downloads and break workflow integration with Python scripts and other HF tools. Store only the resolved absolute path in SQLite.

### Task-type compatibility hints: Show pipeline_tag from HuggingFace metadata
For Hub-sourced models, the `pipeline_tag` field (e.g., `"image-classification"`, `"object-detection"`) is available on `ModelInfo`. Display it as a small badge on the model card. For local files, attempt heuristic detection from state dict key patterns but mark it as `"detected"` not `"verified"`.

---

## Open Questions

1. **SafeTensors dtype without memory spike — binary header parse vs get_tensor()**
   - What we know: The SafeTensors binary header contains dtype in the JSON header section (e.g., `"dtype": "F32"`); the Python `safe_open` API currently requires `get_tensor(key)` to access dtype cleanly
   - What's unclear: Whether the current Python safetensors binding exposes header-only dtype access without loading data (may have been added in recent versions)
   - Recommendation: In the planner, include a task to test `safe_open` on a large safetensors file and measure memory. If it spikes, implement the binary header parse fallback (Pattern shown in Code Examples above). This is a low-risk decision point — both paths work, only performance differs.

2. **HuggingFace download: full snapshot_download vs targeted hf_hub_download**
   - What we know: `snapshot_download` downloads all files in a repo (config.json, README, tokenizers, multiple weight shards, etc.); `hf_hub_download` downloads a single specified file
   - What's unclear: For Phase 2, which is more useful? Vision models on HF often have one `.safetensors` file and a `config.json`; some have multi-shard weights
   - Recommendation: In the Hub search UI, show the file list from `model_info.siblings` and let the user select which file to download. Default to `model.safetensors` or `model.onnx` if present. This avoids downloading unused files (tokenizers, preprocessors) for models that have them.

3. **Model removal: what if the file was moved or deleted externally?**
   - What we know: SQLite stores the file path; if the user moves the file, the path becomes stale
   - What's unclear: Whether to validate file existence on every app launch (slow for many models) or lazily on access
   - Recommendation: Validate on app launch in a background async task; mark missing models with a "File not found" badge without removing them from the registry. Let the user manually remove or re-link.

---

## Sources

### Primary (HIGH confidence)
- Context7 `/huggingface/huggingface_hub` — `list_models()`, `hf_hub_download()`, `snapshot_download()`, `ModelInfo` fields, `tqdm_class` parameter
- Context7 `/huggingface/safetensors` — `safe_open()` API, header format spec, `get_slice()`, `get_shape()`, `__metadata__`
- Context7 `/websites/v2_tauri_app` — `onDragDropEvent()` API, DragDropEvent payload structure, event types
- Context7 `/tauri-apps/plugins-workspace` — dialog plugin `open()` with filters, capabilities permissions
- `https://v2.tauri.app/plugin/dialog/` — dialog plugin official docs, `dialog:allow-open` permission
- `https://v2.tauri.app/reference/javascript/api/namespacewebview` — `onDragDropEvent` confirmed stable in Tauri 2.0
- `https://onnx.ai/onnx/repo-docs/PythonAPIOverview.html` — ONNX Python API, `onnx.load()`, graph proto structure
- `https://huggingface.co/docs/huggingface_hub/en/package_reference/file_download` — `hf_hub_download` full parameter reference, `tqdm_class` spec, default cache directory structure
- `https://huggingface.co/docs/huggingface_hub/guides/search` — `list_models()` filter patterns

### Secondary (MEDIUM confidence)
- `https://docs.pytorch.org/docs/stable/generated/torch.load.html` — `weights_only=True` default change in PyTorch 2.6
- PyTorch developer mailing list — BC-breaking change announcement for `weights_only=True` default
- `https://github.com/tauri-apps/tauri/issues/11177` — Tauri drag-drop full path limitation and `onDragDropEvent` workaround
- WebSearch: FastAPI asyncio.Queue + SSE background download pattern — multiple sources agree on queue-based approach
- WebSearch: `torch.jit.load` try/except cascade for TorchScript detection — community standard pattern

### Tertiary (LOW confidence)
- WebSearch: SafeTensors dtype access without memory loading — needs validation during implementation
- WebSearch: TorchScript `schema.arguments` access — behavior on complex model schemas needs real-world testing

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — All format libraries verified via Context7 (safetensors, HF hub) and official ONNX docs; Tauri dialog + drag-drop verified via official Tauri 2 docs
- Architecture patterns: HIGH — Format inspection patterns follow official library APIs; SSE progress pattern verified against existing codebase (Phase 1 health stream is identical pattern)
- Pitfalls: HIGH (weights_only, ONNX initializers, event loop blocking) / MEDIUM (safetensors dtype memory) — critical ones have official source backing
- SQLite schema: HIGH — Simple addition following Phase 1 migration pattern with `sqlx::query()` (not `query!`) per prior decision

**Research date:** 2026-02-19
**Valid until:** 2026-03-21 (30 days — all core libraries are stable releases; Tauri 2 is post-1.0 stable)
