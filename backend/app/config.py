"""Configuration and runtime capability discovery for RetinaX backend."""

from __future__ import annotations

import importlib.util
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Environment-backed runtime settings for RetinaX backend services."""

    model_config = SettingsConfigDict(
        env_prefix="RETINAX_",
        env_file=(".env", "backend/.env"),
        extra="ignore",
    )

    env: str = "development"
    api_host: str = "127.0.0.1"
    api_port: int = 8000
    database_url: str = "sqlite:///./backend/retinax.db"
    storage_dir: str = "./backend/storage"
    secret_key: str = "retinax-dev-session-secret-key"

    cnn_weights: str = ""
    unet_weights: str = ""
    cnn_version: str = "retinax-icdr-cnn-v1"

    enable_matlab: bool = True
    matlab_scripts_dir: str = "./matlab"
    max_upload_bytes: int = 20 * 1024 * 1024


settings = Settings()


def _has_module(name: str) -> bool:
    return importlib.util.find_spec(name) is not None


def get_runtime_capabilities() -> dict[str, object]:
    """Inspect installed imaging, deep-learning, and MATLAB packages."""
    cnn_path = Path(settings.cnn_weights) if settings.cnn_weights else None
    unet_path = Path(settings.unet_weights) if settings.unet_weights else None
    return {
        "python_numpy": _has_module("numpy"),
        "python_pillow": _has_module("PIL"),
        "opencv": _has_module("cv2"),
        "scipy": _has_module("scipy"),
        "scikit_image": _has_module("skimage"),
        "pytorch": _has_module("torch"),
        "tensorflow": _has_module("tensorflow"),
        "matlab_engine": _has_module("matlab.engine") and settings.enable_matlab,
        "cnn_weights_configured": bool(cnn_path and cnn_path.is_file()),
        "unet_weights_configured": bool(unet_path and unet_path.is_file()),
    }
