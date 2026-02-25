"""VisionForge sidecar main application entry point."""

import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from sidecar.routers.datasets import router as datasets_router
from sidecar.routers.health import router as health_router
from sidecar.routers.hub import router as hub_router
from sidecar.routers.hub_datasets import router as hub_datasets_router
from sidecar.routers.models import router as models_router
from sidecar.routers.runs import router as runs_router
from sidecar.routers.system import router as system_router

app = FastAPI(
    title="VisionForge Sidecar",
    version="0.1.0",
    description="Python backend sidecar for VisionForge — handles ML inference, GPU detection, and hardware monitoring.",
)

# Allow Tauri frontend origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:1420",
        "http://127.0.0.1:1420",
        "tauri://localhost",
        "https://tauri.localhost",
        "http://tauri.localhost",
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routers
app.include_router(health_router)
app.include_router(system_router, prefix="/system")
app.include_router(models_router)
app.include_router(hub_router)
app.include_router(hub_datasets_router)
app.include_router(datasets_router)
app.include_router(runs_router)


@app.get("/")
async def root():
    """Root endpoint — identifies the sidecar."""
    return {"name": "VisionForge Sidecar", "version": "0.1.0"}


@app.on_event("startup")
async def on_startup():
    """Startup hook — warm the GPU detection cache and log status."""
    port = os.environ.get("VISIONFORGE_PORT", "8765")
    print(f"VisionForge sidecar started on port {port}", flush=True)

    # Warm GPU detection cache and log the result immediately so the
    # Tauri shell (and the developer console) can show hardware status
    # without waiting for the first /system/info request.
    try:
        from sidecar.services.gpu_detector import detect_compute_device

        info = detect_compute_device()
        device = info.get("device", "cpu")
        gpu = info.get("gpu")

        if device == "cuda" and gpu:
            name = gpu.get("name", "Unknown GPU")
            cuda_ver = gpu.get("cuda_version", "?")
            print(f"GPU detected: {name} (CUDA {cuda_ver})", flush=True)
        elif device == "mps":
            print("GPU detected: Apple Silicon (MPS)", flush=True)
        else:
            print("No GPU detected, running in CPU mode", flush=True)
    except Exception as exc:  # pragma: no cover
        print(f"GPU detection skipped during startup: {exc}", flush=True)
