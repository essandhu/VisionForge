"""Format-aware model metadata extraction for PyTorch, ONNX, and SafeTensors files."""

import json
import os
import struct
from pathlib import Path

# ---------------------------------------------------------------------------
# Architecture inference helpers
# ---------------------------------------------------------------------------

_TRANSFORMER_KEYS = {"attention", "transformer", "self_attn", "cross_attn", "mha"}
_CNN_KEYS = {"conv", "bn", "batchnorm"}
_RNN_KEYS = {"lstm", "gru", "rnn"}
_MLP_KEYS = {"linear", "fc", "dense"}


def _infer_architecture_from_keys(keys: list[str]) -> str:
    """Infer architecture type from parameter/tensor name patterns."""
    lowered = [k.lower() for k in keys]
    joined = " ".join(lowered)

    if any(kw in joined for kw in _TRANSFORMER_KEYS):
        return "transformer"
    if any(k for k in lowered if "conv" in k) and any(
        k for k in lowered if "bn" in k or "batchnorm" in k
    ):
        return "cnn"
    if any(kw in joined for kw in _RNN_KEYS):
        return "rnn"
    if any(kw in joined for kw in _MLP_KEYS):
        return "mlp"
    return "unknown"


def _infer_architecture_from_op_types(op_types: list[str]) -> str:
    """Infer architecture type from ONNX node op types."""
    joined = " ".join(op_types).lower()
    if "attention" in joined:
        return "transformer"
    if "conv" in joined and "batchnormalization" in joined:
        return "cnn"
    if "lstm" in joined or "gru" in joined:
        return "rnn"
    return "unknown"


# ---------------------------------------------------------------------------
# PyTorch inspector
# ---------------------------------------------------------------------------

def _collect_parameters(obj, prefix: str = "", depth: int = 0) -> dict:
    """Recursively collect tensor parameters from an nn.Module or stub object.

    Walks ``_parameters`` and ``_modules`` dicts (the internal nn.Module
    storage) so this works for both real nn.Modules and stub-loaded objects
    whose ``__setstate__`` restored these dicts.
    """
    if depth > 30:
        return {}

    result: dict = {}

    # Direct parameters on this module
    params = getattr(obj, "_parameters", None)
    if isinstance(params, dict):
        for name, tensor in params.items():
            if tensor is not None and hasattr(tensor, "numel"):
                key = f"{prefix}{name}" if prefix else name
                result[key] = tensor

    # Recurse into child modules
    modules = getattr(obj, "_modules", None)
    if isinstance(modules, dict):
        for name, child in modules.items():
            if child is not None:
                child_prefix = f"{prefix}{name}." if prefix else f"{name}."
                result.update(_collect_parameters(child, child_prefix, depth + 1))

    return result


def _stub_load(file_path: str):
    """Load a PyTorch checkpoint using a stub unpickler.

    When the checkpoint contains custom classes (e.g. ``models.yolo.Model``),
    the standard unpickler fails with ``ModuleNotFoundError``.  This helper
    replaces unknown classes with lightweight stubs so that the tensor data
    and checkpoint structure are still accessible for metadata extraction.
    """
    import pickle
    import types
    import io

    import torch

    class _StubObject:
        """Catch-all placeholder for unpickleable model classes."""

        def __init__(self, *args, **kwargs):
            pass

        def __setstate__(self, state):
            if isinstance(state, dict):
                self.__dict__.update(state)

    class _StubUnpickler(pickle.Unpickler):
        def find_class(self, module: str, name: str):
            try:
                return super().find_class(module, name)
            except (ModuleNotFoundError, AttributeError):
                # Return a dynamic stub class named after the missing class
                return type(name, (_StubObject,), {})

    # Build a pickle_module proxy that torch.load can use
    stub_pickle = types.ModuleType("_stub_pickle")
    stub_pickle.Unpickler = _StubUnpickler  # type: ignore[attr-defined]
    stub_pickle.load = pickle.load  # type: ignore[attr-defined]

    return torch.load(
        file_path,
        map_location="cpu",
        weights_only=False,
        pickle_module=stub_pickle,  # type: ignore[arg-type]
    )


def _extract_state_dict_metadata(data, file_size_bytes: int, *, unsafe_load: bool) -> dict:
    """Extract metadata from a loaded PyTorch checkpoint or state dict.

    Works with both raw state dicts and checkpoint wrappers (e.g. YOLOv5's
    ``{"model": <nn.Module>, ...}`` format).

    When *unsafe_load* is True, the format is tagged as ``pytorch-full-model``
    and ``unsafe_load`` is set in ``format_specific`` so the UI can warn.
    """
    import torch

    # Unwrap common checkpoint wrapper formats
    state_dict = None
    model_obj = None

    def _is_module_like(obj) -> bool:
        """True for real nn.Modules and stub objects with _parameters/_modules."""
        if isinstance(obj, torch.nn.Module):
            return True
        return (
            hasattr(obj, "_parameters")
            and hasattr(obj, "_modules")
            and isinstance(getattr(obj, "_parameters", None), dict)
        )

    if isinstance(data, dict):
        # YOLOv5 checkpoints: {"model": nn.Module, "ema": nn.Module, ...}
        for key in ("model", "ema"):
            candidate = data.get(key)
            if candidate is not None and _is_module_like(candidate):
                model_obj = candidate
                break

        if model_obj is None:
            # Standard checkpoint: {"state_dict": {...}} or raw state dict
            if "state_dict" in data:
                state_dict = data["state_dict"]
            else:
                state_dict = data
    elif _is_module_like(data):
        model_obj = data
    else:
        state_dict = {}

    # Extract parameters from either nn.Module or state dict
    if model_obj is not None:
        tensor_entries = _collect_parameters(model_obj)
    else:
        tensor_entries = {
            k: v for k, v in state_dict.items() if hasattr(v, "numel")
        }

    total_parameters = sum(v.numel() for v in tensor_entries.values())

    layer_summary = [
        {
            "name": name,
            "shape": list(tensor.shape),
            "dtype": str(tensor.dtype).replace("torch.", ""),
            "params": tensor.numel(),
        }
        for name, tensor in list(tensor_entries.items())[:200]
    ]

    keys = list(tensor_entries.keys())
    architecture_type = _infer_architecture_from_keys(keys)

    fmt = "pytorch-full-model" if unsafe_load else "pytorch-state-dict"
    specific: dict = {"key_count": len(tensor_entries)}
    if unsafe_load:
        specific["unsafe_load"] = True

    return {
        "format": fmt,
        "file_size_bytes": file_size_bytes,
        "total_parameters": total_parameters,
        "architecture_type": architecture_type,
        "input_shapes": None,
        "output_shapes": None,
        "format_specific": specific,
        "layer_summary": layer_summary,
    }


def inspect_pytorch_file(file_path: str) -> dict:
    """Extract metadata from a PyTorch .pt / .pth file.

    Tries TorchScript first, then safe state-dict, then full checkpoint load.
    """
    try:
        import torch
    except ImportError as exc:
        raise ValueError(f"torch is not installed: {exc}") from exc

    file_size_bytes = os.path.getsize(file_path)

    # ── Attempt 1: TorchScript ──────────────────────────────────────────────
    try:
        scripted = torch.jit.load(file_path, map_location="cpu")
        scripted.eval()

        # Collect parameters
        params = list(scripted.named_parameters())
        total_parameters = sum(p.numel() for _, p in params)

        # Try to get input shapes from the forward schema
        input_shapes = None
        try:
            schema = scripted.forward.schema
            input_shapes = [
                str(arg.type) for arg in schema.arguments if arg.name not in ("self", "")
            ]
        except Exception:
            input_shapes = None

        layer_summary = [
            {
                "name": name,
                "shape": list(param.shape),
                "dtype": str(param.dtype).replace("torch.", ""),
                "params": param.numel(),
            }
            for name, param in params[:200]
        ]

        keys = [name for name, _ in params]
        architecture_type = _infer_architecture_from_keys(keys)

        return {
            "format": "pytorch-torchscript",
            "file_size_bytes": file_size_bytes,
            "total_parameters": total_parameters,
            "architecture_type": architecture_type,
            "input_shapes": input_shapes,
            "output_shapes": None,
            "format_specific": {
                "original_name": getattr(scripted, "original_name", None),
            },
            "layer_summary": layer_summary,
        }
    except (RuntimeError, Exception):
        pass

    # ── Attempt 2: State dict (weights_only=True — safe) ────────────────────
    safe_load_error = None
    try:
        data = torch.load(file_path, map_location="cpu", weights_only=True)
        return _extract_state_dict_metadata(data, file_size_bytes, unsafe_load=False)
    except Exception as exc:
        safe_load_error = exc

    # ── Attempt 3: Full checkpoint (weights_only=False) ───────────────────
    # Many real-world models (YOLOv5, custom checkpoints) save entire model
    # objects via pickle.  The user explicitly chose this file through a file
    # dialog, implying trust.  We flag the metadata so the UI can warn.
    try:
        data = torch.load(file_path, map_location="cpu", weights_only=False)
        return _extract_state_dict_metadata(data, file_size_bytes, unsafe_load=True)
    except ModuleNotFoundError:
        pass  # Fall through to stub unpickler
    except Exception as exc:
        raise ValueError(
            f"Cannot inspect PyTorch file '{file_path}': failed TorchScript, "
            f"safe state-dict, and full checkpoint loading. "
            f"Safe-load error: {safe_load_error}  |  Full-load error: {exc}"
        ) from exc

    # ── Attempt 4: Stub unpickler for checkpoints with missing classes ────
    # Models like YOLOv5 pickle the full nn.Module including custom classes
    # (models.yolo.Model).  Without the original codebase installed,
    # pickle.Unpickler.find_class fails.  A stub unpickler replaces unknown
    # classes with placeholders so we can still extract the tensor data.
    try:
        data = _stub_load(file_path)
        return _extract_state_dict_metadata(data, file_size_bytes, unsafe_load=True)
    except Exception as exc:
        raise ValueError(
            f"Cannot inspect PyTorch file '{file_path}': all loading "
            f"strategies failed. Original safe-load error: {safe_load_error}  |  "
            f"Stub-load error: {exc}"
        ) from exc


# ---------------------------------------------------------------------------
# ONNX inspector
# ---------------------------------------------------------------------------

def _onnx_shape(type_proto) -> list | None:
    """Extract shape information from an ONNX TypeProto."""
    try:
        tensor_type = type_proto.tensor_type
        if not tensor_type.HasField("shape"):
            return None
        dims = []
        for dim in tensor_type.shape.dim:
            if dim.HasField("dim_param"):
                dims.append(dim.dim_param)  # dynamic — e.g. "batch_size"
            elif dim.HasField("dim_value"):
                dims.append(dim.dim_value)
            else:
                dims.append(None)
        return dims
    except Exception:
        return None


def inspect_onnx_file(file_path: str) -> dict:
    """Extract metadata from an ONNX model file."""
    try:
        import numpy as np
        import onnx
    except ImportError as exc:
        raise ValueError(f"onnx/numpy are not installed: {exc}") from exc

    file_size_bytes = os.path.getsize(file_path)

    model = onnx.load(file_path)

    # Validate — skip for very large files to avoid OOM
    if file_size_bytes < 500 * 1024 * 1024:
        try:
            onnx.checker.check_model(model)
        except Exception:
            pass  # Non-fatal — continue with what we have

    graph = model.graph

    # Names of initializers — filter from graph.input to avoid
    # counting weights as inputs (ONNX opset < 9 quirk)
    initializer_names = {init.name for init in graph.initializer}

    # Input shapes (excluding weight initializers)
    input_shapes = []
    for inp in graph.input:
        if inp.name not in initializer_names:
            shape = _onnx_shape(inp.type)
            input_shapes.append({"name": inp.name, "shape": shape})

    # Output shapes
    output_shapes = []
    for out in graph.output:
        shape = _onnx_shape(out.type)
        output_shapes.append({"name": out.name, "shape": shape})

    # Parameter count from initializers
    total_parameters = 0
    for init in graph.initializer:
        if init.dims:
            try:
                total_parameters += int(np.prod(init.dims))
            except Exception:
                pass

    # Opset version (domain "" or "ai.onnx" = standard ONNX opset)
    opset_version = None
    for opset in model.opset_import:
        if opset.domain in ("", "ai.onnx"):
            opset_version = opset.version
            break

    # Node / layer summary (cap at 200)
    nodes = list(graph.node)
    layer_summary = [
        {"name": node.name or f"node_{i}", "op_type": node.op_type}
        for i, node in enumerate(nodes[:200])
    ]
    node_count = len(nodes)
    op_types = [node.op_type for node in nodes]
    architecture_type = _infer_architecture_from_op_types(op_types)

    # Custom metadata
    metadata_props = {prop.key: prop.value for prop in model.metadata_props}

    return {
        "format": "onnx",
        "file_size_bytes": file_size_bytes,
        "total_parameters": total_parameters,
        "architecture_type": architecture_type,
        "input_shapes": input_shapes,
        "output_shapes": output_shapes,
        "format_specific": {
            "opset_version": opset_version,
            "ir_version": model.ir_version,
            "producer_name": model.producer_name,
            "producer_version": model.producer_version,
            "node_count": node_count,
            "metadata_props": metadata_props,
        },
        "layer_summary": layer_summary,
    }


# ---------------------------------------------------------------------------
# SafeTensors inspector
# ---------------------------------------------------------------------------

def _parse_safetensors_header(file_path: str) -> tuple[dict, int]:
    """Parse the SafeTensors binary header without loading tensors into memory.

    Format: 8-byte little-endian uint64 = header size, then JSON header.
    Returns (header_dict, header_bytes_consumed).
    """
    with open(file_path, "rb") as f:
        size_bytes = f.read(8)
        if len(size_bytes) < 8:
            raise ValueError("File is too small to be a valid SafeTensors file")
        header_size = struct.unpack("<Q", size_bytes)[0]
        if header_size > 100 * 1024 * 1024:  # 100 MB header sanity cap
            raise ValueError(f"SafeTensors header too large: {header_size} bytes")
        header_bytes = f.read(header_size)
    header = json.loads(header_bytes)
    return header, 8 + header_size


def inspect_safetensors_file(file_path: str) -> dict:
    """Extract metadata from a SafeTensors model file."""
    file_size_bytes = os.path.getsize(file_path)

    header, _ = _parse_safetensors_header(file_path)

    # __metadata__ is a special key for custom metadata
    custom_metadata = header.pop("__metadata__", {})

    # dtype string mapping — SafeTensors uses "F32", "F16", "BF16", "I64", etc.
    total_parameters = 0
    layer_summary = []
    keys = []

    for name, info in header.items():
        shape = info.get("shape", [])
        dtype = info.get("dtype", "unknown")
        params = 1
        for dim in shape:
            params *= dim

        total_parameters += params
        keys.append(name)

        if len(layer_summary) < 200:
            layer_summary.append(
                {
                    "name": name,
                    "shape": shape,
                    "dtype": dtype,
                    "params": params,
                }
            )

    architecture_type = _infer_architecture_from_keys(keys)

    return {
        "format": "safetensors",
        "file_size_bytes": file_size_bytes,
        "total_parameters": total_parameters,
        "architecture_type": architecture_type,
        "input_shapes": None,
        "output_shapes": None,
        "format_specific": {
            "tensor_count": len(keys),
            "custom_metadata": custom_metadata,
        },
        "layer_summary": layer_summary,
    }


# ---------------------------------------------------------------------------
# Unified entry point
# ---------------------------------------------------------------------------

_SUPPORTED_EXTENSIONS = {".pt", ".pth", ".onnx", ".safetensors"}


def inspect_model_file(file_path: str) -> dict:
    """Inspect a model file and return unified metadata.

    Dispatches to the appropriate format-specific inspector based on file extension.
    Returns a unified dict with keys: format, file_size_bytes, total_parameters,
    architecture_type, input_shapes, output_shapes, format_specific, layer_summary.

    Raises ValueError on unsupported format or inspection failure.
    """
    path = Path(file_path)
    ext = path.suffix.lower()

    if ext not in _SUPPORTED_EXTENSIONS:
        raise ValueError(
            f"Unsupported model format '{ext}'. "
            f"Supported: {', '.join(sorted(_SUPPORTED_EXTENSIONS))}"
        )

    if not path.exists():
        raise ValueError(f"File not found: {file_path}")

    try:
        if ext in (".pt", ".pth"):
            return inspect_pytorch_file(file_path)
        elif ext == ".onnx":
            return inspect_onnx_file(file_path)
        elif ext == ".safetensors":
            return inspect_safetensors_file(file_path)
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(
            f"Unexpected error inspecting '{path.name}': {exc}"
        ) from exc


# ---------------------------------------------------------------------------
# Self-test
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    public_fns = [
        "inspect_model_file",
        "inspect_pytorch_file",
        "inspect_onnx_file",
        "inspect_safetensors_file",
    ]
    print("model_inspector public functions:")
    for fn in public_fns:
        obj = globals().get(fn)
        print(f"  {fn}: {obj}")
    print("Module loaded successfully.")
