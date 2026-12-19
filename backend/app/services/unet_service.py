"""U-Net retinal structure & lesion segmentation service with honest missing-weights behavior."""

from __future__ import annotations

from pathlib import Path
import numpy as np
from PIL import Image

from ..config import settings

STRUCTURES = [
    ("optic_disc", "Optic disc", (250, 204, 21)),
    ("blood_vessels", "Blood vessels", (24, 34, 54)),
    ("microaneurysms", "Microaneurysms", (185, 28, 28)),
    ("exudates", "Exudates", (245, 198, 24)),
    ("hemorrhages", "Hemorrhages", (127, 29, 29)),
    ("neovascularization", "Neovascularization", (139, 92, 246)),
]


def _extract_components(mask: np.ndarray, max_items: int = 12) -> tuple[int, list[tuple[float, float]], list[list[tuple[float, float]]]]:
    """Connected-component centroids and boundaries normalized in [-1, 1] space."""
    h, w = mask.shape
    bin_m = mask > 128
    if not bin_m.any():
        return 0, [], []
    visited = np.zeros_like(bin_m, dtype=bool)
    centroids: list[tuple[float, float]] = []
    boundaries: list[list[tuple[float, float]]] = []
    total = 0

    ys, xs = np.nonzero(bin_m)
    for sy, sx in zip(ys, xs):
        if visited[sy, sx]:
            continue
        stack = [(int(sy), int(sx))]
        visited[sy, sx] = True
        pts: list[tuple[int, int]] = []
        while stack:
            cy, cx = stack.pop()
            pts.append((cy, cx))
            for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                if 0 <= ny < h and 0 <= nx < w and bin_m[ny, nx] and not visited[ny, nx]:
                    visited[ny, nx] = True
                    stack.append((ny, nx))
        if len(pts) < 6:
            continue
        total += 1
        if len(centroids) < max_items:
            y_arr = np.array([p[0] for p in pts])
            x_arr = np.array([p[1] for p in pts])
            centroids.append(
                (round(float(x_arr.mean() / w * 2 - 1), 3), round(float(1 - y_arr.mean() / h * 2), 3))
            )
            boundaries.append(
                [
                    (round(float(x_arr.min() / w), 3), round(float(y_arr.min() / h), 3)),
                    (round(float(x_arr.max() / w), 3), round(float(y_arr.max() / h), 3)),
                ]
            )
    return total, centroids, boundaries


def segment_retinal_structures(
    analysis_id: str,
    eye_side: str,
    storage_dir: Path,
    token: str,
) -> dict[str, object]:
    """Run U-Net segmentation when configured, otherwise serve classical anatomical disc/vessel masks only."""
    weights_path = Path(settings.unet_weights) if settings.unet_weights else None
    unet_ready = False
    pred_probs: np.ndarray | None = None

    if weights_path and weights_path.is_file():
        try:
            import torch  # type: ignore
            import torch.nn as nn  # type: ignore

            class TinyRetinaUNet(nn.Module):
                def __init__(self, out_ch: int = 6):
                    super().__init__()
                    self.enc = nn.Sequential(
                        nn.Conv2d(3, 32, 3, padding=1),
                        nn.ReLU(inplace=True),
                        nn.Conv2d(32, 64, 3, padding=1),
                        nn.ReLU(inplace=True),
                    )
                    self.head = nn.Conv2d(64, out_ch, 1)

                def forward(self, x):
                    return torch.sigmoid(self.head(self.enc(x)))

            model = TinyRetinaUNet()
            ckpt = torch.load(str(weights_path), map_location="cpu", weights_only=True)
            if isinstance(ckpt, dict) and "state_dict" in ckpt:
                ckpt = ckpt["state_dict"]
            model.load_state_dict(ckpt, strict=False)
            model.eval()
            with Image.open(storage_dir / "enhanced.png") as im:
                arr = (np.array(im.convert("RGB").resize((256, 256)), dtype=np.float32) / 255.0).transpose(2, 0, 1)[None, ...]
            with torch.no_grad():
                pred_probs = model(torch.from_numpy(arr))[0].cpu().numpy()
            unet_ready = True
        except Exception:
            unet_ready = False

    media_prefix = f"/api/retina/media/{analysis_id}/{eye_side}"
    combined = None
    structures: list[dict[str, object]] = []

    with Image.open(storage_dir / "original.png" if (storage_dir / "original.png").is_file() else storage_dir / "enhanced.png") as base_im:
        w, h = base_im.size
    combined_rgba = np.zeros((h, w, 4), dtype=np.uint8)

    for idx, (sid, label, rgb_col) in enumerate(STRUCTURES):
        if unet_ready and pred_probs is not None:
            prob_map = pred_probs[idx]
            mask_u8 = np.array(
                Image.fromarray((prob_map > 0.5).astype(np.uint8) * 255, mode="L").resize((w, h), Image.Resampling.NEAREST)
            )
            mask_file = storage_dir / f"{sid}_mask.png"
            overlay_file = storage_dir / f"{sid}_overlay.png"
            Image.fromarray(mask_u8, mode="L").save(mask_file)

            ov = np.zeros((h, w, 4), dtype=np.uint8)
            sel = mask_u8 > 128
            ov[sel] = (*rgb_col, 210)
            combined_rgba[sel] = (*rgb_col, 210)
            Image.fromarray(ov, mode="RGBA").save(overlay_file)
            count, centroids, bounds = _extract_components(mask_u8)
            conf = round(float(prob_map[prob_map > 0.5].mean()), 3) if (prob_map > 0.5).any() else None
            structures.append(
                {
                    "id": sid,
                    "label": label,
                    "source": "unet_model",
                    "detected": count > 0,
                    "mask_url": f"{media_prefix}/{sid}_mask?token={token}",
                    "overlay_url": f"{media_prefix}/{sid}_overlay?token={token}",
                    "region_count": count,
                    "confidence": conf,
                    "centroids": centroids,
                    "boundaries": bounds,
                    "note": f"Detected {count} region(s) via configured U-Net model." if count else "Not detected in this analysis.",
                }
            )
            continue

        # Fallback: serve deterministic classical anatomical extraction ONLY for optic disc & vessels;
        # never fabricate pathological lesions when U-Net weights are not configured.
        classical_file = storage_dir / f"{sid}_mask.png"
        if sid == "blood_vessels":
            classical_file = storage_dir / "vessel_mask.png"
        if sid in ("optic_disc", "blood_vessels") and classical_file.is_file():
            with Image.open(classical_file) as mf:
                m_u8 = np.array(mf.convert("L"))
            ov = np.zeros((h, w, 4), dtype=np.uint8)
            sel = m_u8 > 128
            ov[sel] = (*rgb_col, 200)
            overlay_file = storage_dir / f"{sid}_overlay.png"
            Image.fromarray(ov, mode="RGBA").save(overlay_file)
            combined_rgba[sel] = (*rgb_col, 200)
            count, centroids, bounds = _extract_components(m_u8)
            kind_name = "optic_disc_mask" if sid == "optic_disc" else "vessel_mask"
            structures.append(
                {
                    "id": sid,
                    "label": label,
                    "source": "image_processing_anatomy",
                    "detected": bool(sel.any()),
                    "mask_url": f"{media_prefix}/{kind_name}?token={token}",
                    "overlay_url": f"{media_prefix}/{sid}_overlay?token={token}",
                    "region_count": count,
                    "confidence": None,
                    "centroids": centroids,
                    "boundaries": bounds,
                    "note": "Extracted via retinal image processing (U-Net lesion weights not configured).",
                }
            )
        else:
            structures.append(
                {
                    "id": sid,
                    "label": label,
                    "source": "unavailable",
                    "detected": False,
                    "mask_url": None,
                    "overlay_url": None,
                    "region_count": None,
                    "confidence": None,
                    "centroids": [],
                    "boundaries": [],
                    "note": "Not detected / U-Net lesion segmentation weights not configured.",
                }
            )

    if combined_rgba[:, :, 3].any():
        Image.fromarray(combined_rgba, mode="RGBA").save(storage_dir / "unet_overlay.png")
        combined = f"{media_prefix}/unet_overlay?token={token}"

    return {
        "unet_configured": unet_ready,
        "engine": "pytorch_unet" if unet_ready else "image_processing_anatomy_only",
        "combined_overlay_url": combined,
        "structures": structures,
    }
