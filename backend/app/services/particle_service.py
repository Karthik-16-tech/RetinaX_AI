"""Backend particle cloud builder for AI Studio 3D retinal visualization."""

from __future__ import annotations

import math
from pathlib import Path
import numpy as np
from PIL import Image

from .image_processing import _extract_fundus_mask

TAG_IDS = {
    "optic_disc": 1,
    "blood_vessels": 2,
    "microaneurysms": 3,
    "exudates": 4,
    "hemorrhages": 5,
    "neovascularization": 6,
}


def build_particle_payload(
    analysis_id: str,
    eye_side: str,
    storage_dir: Path,
    unet_configured: bool,
    grid: int = 96,
) -> dict[str, object]:
    """Generate authentic pixel-backed 3D particle coordinates and segmentation feature tags."""
    orig_path = storage_dir / "original.png"
    if not orig_path.is_file():
        orig_path = storage_dir / "enhanced.png"

    with Image.open(orig_path) as im:
        rgb = np.array(im.convert("RGB").resize((grid, grid), Image.Resampling.BILINEAR))

    fg, interior = _extract_fundus_mask(rgb)

    masks: dict[int, np.ndarray | None] = {}
    mask_files = {
        1: storage_dir / "optic_disc_mask.png",
        2: storage_dir / "vessel_mask.png",
        3: storage_dir / "microaneurysms_mask.png",
        4: storage_dir / "exudates_mask.png",
        5: storage_dir / "hemorrhages_mask.png",
        6: storage_dir / "neovascularization_mask.png",
    }
    for tid, path in mask_files.items():
        if path.is_file():
            with Image.open(path) as mf:
                masks[tid] = np.array(mf.convert("L").resize((grid, grid), Image.Resampling.NEAREST)) > 110
        else:
            masks[tid] = None

    half = grid / 2.0
    inv = 1.0 / (half * 1.04)

    sums = {name: [0.0, 0.0, 0] for name in TAG_IDS}
    detected = {name: False for name in TAG_IDS}
    points: list[list[float]] = []

    for py in range(grid):
        for px in range(grid):
            if not fg[py, px]:
                continue
            x = (px - half) * inv
            y = (half - py) * inv
            r2 = x * x + y * y
            if r2 >= 0.85:
                continue
            z = -math.sqrt(max(0.0, 0.94 * 0.94 - r2))

            tag = 0
            for name, tid in (
                ("neovascularization", 6),
                ("hemorrhages", 5),
                ("exudates", 4),
                ("microaneurysms", 3),
                ("optic_disc", 1),
                ("blood_vessels", 2),
            ):
                m = masks.get(tid)
                if m is not None and m[py, px] and (tid in (1, 2) or unet_configured or interior[py, px]):
                    tag = tid
                    detected[name] = True
                    sums[name][0] += x
                    sums[name][1] += y
                    sums[name][2] += 1
                    break

            r, g, b = rgb[py, px]
            points.append(
                [
                    round(x, 4),
                    round(y, 4),
                    round(z, 4),
                    round(r / 255.0, 4),
                    round(g / 255.0, 4),
                    round(b / 255.0, 4),
                    float(tag),
                ]
            )

    centroids: dict[str, tuple[float, float]] = {}
    for name, (sx, sy, cnt) in sums.items():
        centroids[name] = (round(sx / cnt, 4), round(sy / cnt, 4)) if cnt else (0.0, 0.0)

    return {
        "analysis_id": analysis_id,
        "eye_side": eye_side,
        "illustrative_notice": "Illustrative 3D reconstruction from uploaded retinal pixels · Not measured retinal depth.",
        "has_clinical_masks": unet_configured,
        "detected_in_scan": detected,
        "centroids": centroids,
        "particle_count": len(points),
        "points": points,
    }
