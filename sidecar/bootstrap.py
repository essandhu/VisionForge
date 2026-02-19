"""
VisionForge sidecar bootstrap.

Responsibilities:
  1. Locate or verify a suitable Python interpreter (>= 3.10).
  2. Create a dedicated venv in the platform app-data directory if one doesn't
     exist yet.
  3. Install requirements into the venv.
  4. Check that the target port is free.
  5. Launch uvicorn (blocking) so this process stays alive as long as the
     server is running — important for Tauri process-lifecycle management.

Cross-platform note on os.execv vs subprocess.run
---------------------------------------------------
On POSIX, os.execv *replaces* the current process image, so Tauri's
child.kill() would kill uvicorn directly. On Windows, os.execv spawns a
child and exits the parent, which means Tauri would kill the now-dead parent
PID and leave uvicorn orphaned.

To keep behaviour consistent across platforms we use subprocess.run()
(blocking). When Tauri kills this bootstrap process the OS will also
terminate the uvicorn child because the subprocess inherits the job object /
process group on both Windows and POSIX.
"""

from __future__ import annotations

import argparse
import os
import platform
import socket
import subprocess
import sys
from pathlib import Path


# ---------------------------------------------------------------------------
# Platform helpers
# ---------------------------------------------------------------------------


def get_app_data_dir() -> Path:
    """Return the platform-specific application data directory for VisionForge."""
    system = platform.system()
    if system == "Windows":
        base = Path(os.environ.get("APPDATA", Path.home() / "AppData" / "Roaming"))
    elif system == "Darwin":
        base = Path.home() / "Library" / "Application Support"
    else:
        # Linux / other POSIX — respect XDG_DATA_HOME if set
        xdg = os.environ.get("XDG_DATA_HOME", "")
        base = Path(xdg) if xdg else (Path.home() / ".local" / "share")

    app_dir = base / "VisionForge"
    app_dir.mkdir(parents=True, exist_ok=True)
    return app_dir


def find_python() -> Path:
    """
    Search PATH for a Python interpreter >= 3.10.

    Checks candidates in descending version preference order so that the
    highest available version is selected first.
    """
    candidates = ["python3.12", "python3.11", "python3.10", "python3", "python"]
    for name in candidates:
        exe = _which(name)
        if exe and _check_version(exe):
            return exe

    print(
        "ERROR: Python 3.10 or later not found on PATH.\n"
        "VisionForge requires Python 3.10+. Please install it from https://www.python.org/downloads/\n"
        "If Python is installed in a non-standard location, set the VISIONFORGE_PYTHON env var to its path.",
        flush=True,
    )
    sys.exit(1)


def _which(name: str) -> Path | None:
    """Return the absolute path to *name* if it is on PATH, else None."""
    import shutil

    found = shutil.which(name)
    return Path(found) if found else None


def _check_version(exe: Path) -> bool:
    """Return True if *exe* reports Python >= 3.10."""
    try:
        result = subprocess.run(
            [str(exe), "--version"],
            capture_output=True,
            text=True,
            timeout=5,
        )
        output = (result.stdout or result.stderr).strip()
        # e.g. "Python 3.11.5"
        parts = output.split()
        if len(parts) >= 2:
            major, minor, *_ = parts[1].split(".")
            return (int(major), int(minor)) >= (3, 10)
    except Exception:
        pass
    return False


# ---------------------------------------------------------------------------
# Venv helpers
# ---------------------------------------------------------------------------


def _venv_python(venv_dir: Path) -> Path:
    """Return the Python executable path inside *venv_dir*."""
    if platform.system() == "Windows":
        return venv_dir / "Scripts" / "python.exe"
    return venv_dir / "bin" / "python"


def ensure_venv(app_data_dir: Path, python_exe: Path) -> Path:
    """
    Create a venv at *app_data_dir/venv* if the Python binary is missing.
    Returns the path to the venv Python executable.
    """
    venv_dir = app_data_dir / "venv"
    venv_python = _venv_python(venv_dir)

    if not venv_python.exists():
        print(
            f"Creating virtual environment at {venv_dir} …",
            flush=True,
        )
        subprocess.run(
            [str(python_exe), "-m", "venv", str(venv_dir)],
            check=True,
        )
        print("Virtual environment created.", flush=True)
    else:
        print(f"Using existing virtual environment at {venv_dir}", flush=True)

    return venv_python


def install_requirements(venv_python: Path, requirements_file: Path) -> None:
    """Install packages listed in *requirements_file* into the venv."""
    print(f"Installing requirements from {requirements_file} …", flush=True)
    subprocess.run(
        [
            str(venv_python),
            "-m",
            "pip",
            "install",
            "-r",
            str(requirements_file),
            "--quiet",
            "--disable-pip-version-check",
        ],
        check=True,
    )
    print("Requirements installed.", flush=True)


# ---------------------------------------------------------------------------
# Port conflict detection
# ---------------------------------------------------------------------------


def check_port_free(port: int) -> None:
    """
    Attempt to bind the given TCP port. Exit with a human-readable error if
    it is already in use.
    """
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            sock.bind(("127.0.0.1", port))
    except OSError:
        print(
            f"ERROR: Port {port} is already in use. "
            f"Kill the existing process or set VISIONFORGE_PORT env var to use a different port.",
            flush=True,
        )
        sys.exit(1)


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Bootstrap the VisionForge Python sidecar."
    )
    parser.add_argument(
        "--port",
        type=int,
        default=int(os.environ.get("VISIONFORGE_PORT", "8765")),
        help="Port for uvicorn to listen on (default: 8765, overrides VISIONFORGE_PORT env var).",
    )
    parser.add_argument(
        "--python",
        type=str,
        default=os.environ.get("VISIONFORGE_PYTHON", ""),
        help="Path to a specific Python executable (overrides auto-detection).",
    )
    args = parser.parse_args()

    port: int = args.port
    custom_python: str = args.python

    # Resolve directories
    app_data_dir = get_app_data_dir()

    # Locate Python interpreter
    if custom_python:
        python_exe = Path(custom_python)
        if not python_exe.exists():
            print(
                f"ERROR: Custom Python path not found: {custom_python}",
                flush=True,
            )
            sys.exit(1)
        if not _check_version(python_exe):
            print(
                f"ERROR: Python at {custom_python} is older than 3.10.",
                flush=True,
            )
            sys.exit(1)
    else:
        python_exe = find_python()

    print(f"Using Python: {python_exe}", flush=True)

    # Ensure venv and install deps
    venv_python = ensure_venv(app_data_dir, python_exe)

    requirements_file = Path(__file__).parent / "requirements.txt"
    install_requirements(venv_python, requirements_file)

    # Verify port availability before starting the server
    check_port_free(port)

    # Launch uvicorn (blocking — this process stays alive as long as the server runs)
    print(f"Starting VisionForge sidecar on port {port} …", flush=True)
    subprocess.run(
        [
            str(venv_python),
            "-m",
            "uvicorn",
            "sidecar.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            str(port),
        ],
        # Run in the sidecar package directory so relative imports work
        cwd=str(Path(__file__).parent.parent),
        check=False,  # Don't raise on non-zero exit — let Tauri manage lifecycle
    )


if __name__ == "__main__":
    main()
