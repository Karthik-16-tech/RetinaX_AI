"""Grad-CAM explainable AI service bound strictly to configured CNN weights."""

from __future__ import annotations

from pathlib import Path
import numpy as np
from PIL import Image

from ..config import settings
from .cnn_service import _load_pytorch_cnn


def generate_gradcam(
    analysis_id: str,
    eye_side: str,
    image_path: Path,
    storage_dir: Path,
    token: str,
) -> dict[str, object]:
    """Compute true gradient-weighted CAM heatmap when CNN weights exist; never synthesize heatmaps."""
    weights_path = Path(settings.cnn_weights) if settings.cnn_weights else None
    disclaimer = (
        "Highlights regions influencing the CNN classification prediction; "
        "not confirmed U-Net lesion segmentation boundaries."
    )

    if not weights_path or not weights_path.is_file():
        return {
            "configured": False,
            "available": False,
            "is_lesion_mask": False,
            "disclaimer": disclaimer,
            "heatmap_url": None,
            "overlay_url": None,
            "highlighted_regions": [],
        }

    try:
        model, torch = _load_pytorch_cnn(weights_path)
        acts = []
        grads = []

        target_layer = model.features[-3]

        def fwd_hook(_m, _inp, out):
            acts.append(out)

        def bwd_hook(_m, _gin, gout):
            grads.append(gout[0])

        h1 = target_layer.register_forward_hook(fwd_hook)
        h2 = target_layer.register_full_backward_hook(bwd_hook)
        try:
            with Image.open(image_path) as im:
                orig_rgb = im.convert("RGB")
                w, h = orig_rgb.size
                arr = (
                    np.array(orig_rgb.resize((256, 256)), dtype=np.float32) / 255.0
                ).transpose(2, 0, 1)[None, ...]
            tensor = torch.from_numpy(arr).requires_grad_(True)
            logits = model(tensor)
            cls_idx = int(torch.argmax(logits, dim=1).item())
            model.zero_grad()
            logits[0, cls_idx].backward()

            a = acts[0][0].detach().cpu().numpy()
            g = grads[0][0].detach().cpu().numpy()
            weights = g.mean(axis=(1, 2))
            cam = np.maximum(0.0, np.tensordot(weights, a, axes=(0, 0)))
            if cam.max() > 0:
                cam /= cam.max()
        finally:
            h1.remove()
            h2.remove()

        cam_img = Image.fromarray((cam * 255).astype(np.uint8), mode="L").resize(
            (w, h), Image.Resampling.BILINEAR
        )
        cam_norm = np.array(cam_img, dtype=np.float32) / 255.0

        rgba = np.zeros((h, w, 4), dtype=np.uint8)
        rgba[:, :, 0] = np.clip(cam_norm * 255.0, 0, 255).astype(np.uint8)
        rgba[:, :, 1] = np.clip((1.0 - np.abs(cam_norm - 0.5) * 2.0) * 210.0, 0, 255).astype(np.uint8)
        rgba[:, :, 2] = np.clip((1.0 - cam_norm) * 200.0, 0, 255).astype(np.uint8)
        rgba[:, :, 3] = np.clip(cam_norm * 200.0, 0, 210).astype(np.uint8)

        Image.fromarray(rgba, mode="RGBA").save(storage_dir / "gradcam_heatmap.png")
        base_rgba = Image.open(image_path).convert("RGBA")
        blended = Image.alpha_composite(base_rgba, Image.fromarray(rgba, mode="RGBA"))
        blended.convert("RGB").save(storage_dir / "gradcam_overlay.png")

        media_prefix = f"/api/retina/media/{analysis_id}/{eye_side}"
        py, px = np.unravel_index(int(np.argmax(cam_norm)), cam_norm.shape)
        return {
            "configured": True,
            "available": True,
            "is_lesion_mask": False,
            "disclaimer": disclaimer,
            "heatmap_url": f"{media_prefix}/gradcam_heatmap?token={token}",
            "overlay_url": f"{media_prefix}/gradcam_overlay?token={token}",
            "highlighted_regions": [
                {"x": round(float(px / w), 3), "y": round(float(py / h), 3), "peak": round(float(cam_norm.max()), 3)}
            ],
        }
    except Exception:
        return {
            "configured": False,
            "available": False,
            "is_lesion_mask": False,
            "disclaimer": disclaimer,
            "heatmap_url": None,
            "overlay_url": None,
            "highlighted_regions": [],
        }
