"""
GPU and hardware detection service for VisionForge.

Detects the best available compute device in priority order:
  1. NVIDIA CUDA (via PyTorch)
  2. Apple Silicon MPS (via PyTorch)
  3. CPU fallback

The detection result is cached at module level after the first call because
CUDA initialisation is expensive. Use the ``refresh=True`` parameter on the
HTTP endpoint (or call ``_clear_cache()`` directly in tests) to force
re-detection.

This function must NEVER raise — callers can always expect a valid dict even
when torch or onnxruntime are not installed.
"""

from __future__ import annotations

import platform
import subprocess
from typing import Any

# Module-level cache — None means "not yet detected".
_cached_result: dict[str, Any] | None = None


def _clear_cache() -> None:
    """Reset the detection cache (useful for testing or forced refresh)."""
    global _cached_result
    _cached_result = None


def _get_torch_info() -> dict[str, Any]:
    """
    Return CUDA/MPS/CPU device info sourced from PyTorch.

    Returns a partial dict with keys: device, gpu (or None), torch_version.
    """
    try:
        import torch  # type: ignore[import]

        torch_version: str = torch.__version__

        if torch.cuda.is_available():
            # --- NVIDIA CUDA ---
            device_name: str = torch.cuda.get_device_name(0)
            props = torch.cuda.get_device_properties(0)
            vram_mb: int = props.total_memory // (1024 * 1024)
            cuda_version: str | None = torch.version.cuda

            # Driver version — try pynvml first, then nvidia-smi
            driver_version: str | None = None
            try:
                import pynvml  # type: ignore[import]

                pynvml.nvmlInit()
                driver_version = pynvml.nvmlSystemGetDriverVersion()
                if isinstance(driver_version, bytes):
                    driver_version = driver_version.decode()
            except Exception:
                try:
                    result = subprocess.run(
                        ["nvidia-smi", "--query-gpu=driver_version", "--format=csv,noheader"],
                        capture_output=True,
                        text=True,
                        timeout=5,
                    )
                    if result.returncode == 0:
                        driver_version = result.stdout.strip().splitlines()[0].strip() or None
                except Exception:
                    pass

            return {
                "device": "cuda",
                "gpu": {
                    "name": device_name,
                    "vram_mb": vram_mb,
                    "cuda_version": cuda_version,
                    "driver_version": driver_version,
                },
                "torch_version": torch_version,
            }

        if torch.backends.mps.is_available():
            # --- Apple Silicon MPS ---
            return {
                "device": "mps",
                "gpu": {
                    "name": "Apple Silicon GPU",
                    "vram_mb": None,  # Unified memory — not separately reportable
                    "cuda_version": None,
                    "driver_version": None,
                },
                "torch_version": torch_version,
            }

        # --- CPU fallback ---
        return {
            "device": "cpu",
            "gpu": None,
            "torch_version": torch_version,
        }

    except ImportError:
        return {
            "device": "cpu",
            "gpu": None,
            "torch_version": "not installed",
        }
    except Exception as exc:
        return {
            "device": "cpu",
            "gpu": None,
            "torch_version": f"error: {exc}",
        }


def _get_onnxruntime_info() -> dict[str, Any]:
    """Return onnxruntime version and available execution providers."""
    try:
        import onnxruntime as ort  # type: ignore[import]

        return {
            "onnxruntime_version": ort.__version__,
            "onnxruntime_providers": ort.get_available_providers(),
        }
    except ImportError:
        return {
            "onnxruntime_version": "not installed",
            "onnxruntime_providers": [],
        }
    except Exception as exc:
        return {
            "onnxruntime_version": f"error: {exc}",
            "onnxruntime_providers": [],
        }


def _get_system_info() -> dict[str, Any]:
    """Return CPU model, core/thread counts, and total RAM."""
    try:
        import psutil  # type: ignore[import]

        cpu_model: str = platform.processor() or "Unknown"
        cores: int | None = psutil.cpu_count(logical=False)
        threads: int | None = psutil.cpu_count(logical=True)
        ram_mb: int = psutil.virtual_memory().total // (1024 * 1024)

        return {
            "cpu": {
                "model": cpu_model,
                "cores": cores,
                "threads": threads,
            },
            "ram_mb": ram_mb,
        }
    except ImportError:
        return {
            "cpu": {
                "model": platform.processor() or "Unknown",
                "cores": None,
                "threads": None,
            },
            "ram_mb": None,
        }
    except Exception as exc:
        return {
            "cpu": {"model": f"error: {exc}", "cores": None, "threads": None},
            "ram_mb": None,
        }


def detect_compute_device(*, refresh: bool = False) -> dict[str, Any]:
    """
    Detect the best available compute device and return full hardware info.

    The result is cached after the first call. Pass ``refresh=True`` to force
    re-detection (e.g., after installing new drivers).

    Return structure::

        {
            "device": "cuda" | "mps" | "cpu",
            "gpu": {
                "name": str,
                "vram_mb": int | None,
                "cuda_version": str | None,
                "driver_version": str | None,
            } | None,
            "cpu": {
                "model": str,
                "cores": int | None,
                "threads": int | None,
            },
            "ram_mb": int | None,
            "python_version": str,
            "torch_version": str,
            "onnxruntime_version": str,
            "onnxruntime_providers": list[str],
        }

    This function never raises — all error paths return a valid dict.
    """
    global _cached_result

    if _cached_result is not None and not refresh:
        return _cached_result

    result: dict[str, Any] = {}

    # Merge torch / device info
    result.update(_get_torch_info())

    # Merge onnxruntime info
    result.update(_get_onnxruntime_info())

    # Merge system info (CPU, RAM)
    result.update(_get_system_info())

    # Python version
    result["python_version"] = platform.python_version()

    _cached_result = result
    return result
