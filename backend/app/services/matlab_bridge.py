"""Thread-safe lazy MATLAB Engine for Python integration adapter."""

from __future__ import annotations

import threading
from pathlib import Path
from typing import Any

from ..config import settings

_LOCK = threading.Lock()
_ENGINE: Any = None
_CHECKED = False


def get_matlab_engine():
    """Start or reuse a MATLAB Engine session when licensed and available; otherwise return None."""
    global _ENGINE, _CHECKED
    if not settings.enable_matlab:
        return None
    if _CHECKED:
        return _ENGINE
    with _LOCK:
        if _CHECKED:
            return _ENGINE
        _CHECKED = True
        try:
            import matlab.engine  # type: ignore

            _ENGINE = matlab.engine.start_matlab("-nodisplay -nosplash")
            scripts_dir = str(Path(settings.matlab_scripts_dir).resolve())
            _ENGINE.addpath(scripts_dir, nargout=0)
        except Exception:
            _ENGINE = None
        return _ENGINE


def get_matlab_status() -> dict[str, object]:
    """Report live availability of MATLAB & Simulink runtime without throwing."""
    eng = get_matlab_engine()
    if eng is None:
        return {
            "matlab_available": False,
            "simulink_available": False,
            "message": "Licensed MATLAB runtime not available; using verified Python runtime.",
        }
    simulink_ok = False
    try:
        simulink_ok = bool(eng.license("test", "Simulink"))
    except Exception:
        simulink_ok = False
    return {
        "matlab_available": True,
        "simulink_available": simulink_ok,
        "message": "MATLAB Image Processing Toolbox connected."
        if not simulink_ok
        else "MATLAB Image Processing Toolbox + Simulink connected.",
    }
