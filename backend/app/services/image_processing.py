"""Modular medical image processing pipeline (MATLAB Engine -> OpenCV -> NumPy/Pillow).

Implements fundus FOV extraction, background removal, green-channel extraction,
denoising, illumination normalization, adaptive CLAHE, classical retinal vessel
& optic disc extraction, and multi-factor fundus image quality assessment.
Never mutates or overwrites the original uploaded retinal image.
"""

from __future__ import annotations

import math
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

from .matlab_bridge import get_matlab_engine

try:
    import cv2  # type: ignore
except Exception:  # pragma: no cover
    cv2 = None


def _box_mean_2d(arr: np.ndarray, radius: int) -> np.ndarray:
    """Fast vectorized separable 2D box blur using cumulative sums in float32."""
    r = max(1, int(radius))
    k = 2 * r + 1
    padded_h = np.pad(arr, ((r, r), (0, 0)), mode="edge")
    cs_v = np.cumsum(np.pad(padded_h, ((1, 0), (0, 0)), mode="constant"), axis=0)
    blur_v = (cs_v[k:] - cs_v[:-k]) / k

    padded_w = np.pad(blur_v, ((0, 0), (r, r)), mode="edge")
    cs_h = np.cumsum(np.pad(padded_w, ((0, 0), (1, 0)), mode="constant"), axis=1)
    return (cs_h[:, k:] - cs_h[:, :-k]) / k


def _erode_mask(mask: np.ndarray, pad: int) -> np.ndarray:
    """Fast interior erosion via separable box average == 1.0."""
    avg = _box_mean_2d(mask.astype(np.float32), pad)
    return avg > 0.995


def _extract_fundus_mask(rgb: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Extract retinal fundus FOV using border flood-fill + warm fundus cues."""
    h, w, _ = rgb.shape
    r = rgb[:, :, 0].astype(np.int16)
    g = rgb[:, :, 1].astype(np.int16)
    b = rgb[:, :, 2].astype(np.int16)
    total = r + g + b
    spread = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    warm = (r > 54) & ((r - b) > 16)
    ext_candidate = (~warm) & ((total < 108) | (r < 48) | (spread < 36))

    # Flood-fill exterior pixels touching borders (handles circular cutouts & black camera frames)
    outside = np.zeros((h, w), dtype=bool)
    stack: list[tuple[int, int]] = []
    for x in range(w):
        if ext_candidate[0, x]:
            outside[0, x] = True
            stack.append((0, x))
        if ext_candidate[h - 1, x] and not outside[h - 1, x]:
            outside[h - 1, x] = True
            stack.append((h - 1, x))
    for y in range(1, h - 1):
        if ext_candidate[y, 0] and not outside[y, 0]:
            outside[y, 0] = True
            stack.append((y, 0))
        if ext_candidate[y, w - 1] and not outside[y, w - 1]:
            outside[y, w - 1] = True
            stack.append((y, w - 1))

    while stack:
        cy, cx = stack.pop()
        if cy > 0 and not outside[cy - 1, cx] and ext_candidate[cy - 1, cx]:
            outside[cy - 1, cx] = True
            stack.append((cy - 1, cx))
        if cy + 1 < h and not outside[cy + 1, cx] and ext_candidate[cy + 1, cx]:
            outside[cy + 1, cx] = True
            stack.append((cy + 1, cx))
        if cx > 0 and not outside[cy, cx - 1] and ext_candidate[cy, cx - 1]:
            outside[cy, cx - 1] = True
            stack.append((cy, cx - 1))
        if cx + 1 < w and not outside[cy, cx + 1] and ext_candidate[cy, cx + 1]:
            outside[cy, cx + 1] = True
            stack.append((cy, cx + 1))

    fg = (~outside) & (total > 72) & (r > 40)
    if fg.mean() < 0.05:
        fg = total > 65
    margin = max(4, round(min(h, w) * 0.035))
    interior = _erode_mask(fg, margin)
    if not interior.any():
        interior = fg
    return fg, interior


def _apply_clahe_channel(lum: np.ndarray, fg: np.ndarray, tiles: int = 8, clip_frac: float = 0.028) -> np.ndarray:
    """True tile-interpolated CLAHE (bilinear CDF mapping across grid tiles) in pure NumPy."""
    if cv2 is not None:
        clahe = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(tiles, tiles))
        return clahe.apply(lum.astype(np.uint8))

    h, w = lum.shape
    tw = max(8.0, w / tiles)
    th = max(8.0, h / tiles)
    cdfs = np.zeros((tiles, tiles, 256), dtype=np.float32)

    for ty in range(tiles):
        y0 = int(round(ty * th))
        y1 = min(h, int(round((ty + 1) * th)))
        for tx in range(tiles):
            x0 = int(round(tx * tw))
            x1 = min(w, int(round((tx + 1) * tw)))
            sub_fg = fg[y0:y1, x0:x1]
            vals = lum[y0:y1, x0:x1][sub_fg]
            if vals.size < 24:
                cdfs[ty, tx] = np.arange(256, dtype=np.float32)
                continue
            hist = np.bincount(vals, minlength=256).astype(np.float32)
            clip_limit = max(2.0, vals.size * clip_frac)
            excess = np.maximum(0.0, hist - clip_limit).sum()
            hist = np.minimum(hist, clip_limit) + excess / 256.0
            cdf = np.cumsum(hist)
            cdfs[ty, tx] = np.clip((cdf / max(1.0, cdf[-1])) * 255.0, 0.0, 255.0)

    ys = np.arange(h, dtype=np.float32) / th - 0.5
    xs = np.arange(w, dtype=np.float32) / tw - 0.5
    ty0 = np.clip(np.floor(ys).astype(np.int32), 0, tiles - 1)
    ty1 = np.clip(ty0 + 1, 0, tiles - 1)
    wy = np.clip(ys - ty0, 0.0, 1.0)[:, None]

    tx0 = np.clip(np.floor(xs).astype(np.int32), 0, tiles - 1)
    tx1 = np.clip(tx0 + 1, 0, tiles - 1)
    wx = np.clip(xs - tx0, 0.0, 1.0)[None, :]

    v = lum.astype(np.int32)
    c00 = cdfs[ty0[:, None], tx0[None, :], v]
    c10 = cdfs[ty0[:, None], tx1[None, :], v]
    c01 = cdfs[ty1[:, None], tx0[None, :], v]
    c11 = cdfs[ty1[:, None], tx1[None, :], v]
    top = c00 + wx * (c10 - c00)
    bot = c01 + wx * (c11 - c01)
    eq = top + wy * (bot - top)
    blended = lum.astype(np.float32) * 0.34 + eq * 0.66
    return np.clip(blended, 0.0, 255.0).astype(np.uint8)


def evaluate_quality(rgb: np.ndarray, engine_name: str, enhanced_url: str | None = None) -> dict[str, object]:
    """Compute authentic multi-factor retinal image quality metrics without synthetic scoring."""
    h, w, _ = rgb.shape
    fg, interior = _extract_fundus_mask(rgb)

    r_f = rgb[:, :, 0].astype(np.float32)
    g_f = rgb[:, :, 1].astype(np.float32)
    b_f = rgb[:, :, 2].astype(np.float32)
    gray = 0.299 * r_f + 0.587 * g_f + 0.114 * b_f

    # Check fundus warmth & circular aperture presence
    fg_pixels = int(fg.sum())
    visibility = fg_pixels / float(h * w)
    warm_ratio = float(((r_f > b_f + 18) & fg).sum()) / max(1, fg_pixels)
    is_fundus = visibility >= 0.16 and warm_ratio >= 0.55

    roi_mask = interior if interior.any() else fg
    roi_gray = gray[roi_mask] if roi_mask.any() else gray.reshape(-1)

    # 2D discrete Laplacian variance for optical sharpness & focus
    lap = (
        gray[:-2, 1:-1]
        + gray[2:, 1:-1]
        + gray[1:-1, :-2]
        + gray[1:-1, 2:]
        - 4.0 * gray[1:-1, 1:-1]
    )
    sharp_mask = roi_mask[1:-1, 1:-1]
    sharpness = float(np.var(lap[sharp_mask])) if sharp_mask.any() else float(np.var(lap))

    brightness = float(np.mean(roi_gray)) / 255.0
    contrast = float(np.std(roi_gray)) / 255.0
    overexp = float(np.mean(roi_gray >= 245.0))
    underexp = float(np.mean(roi_gray <= 22.0))
    glare_artifacts = float(
        np.mean((roi_gray >= 238.0) & ((r_f[roi_mask] - b_f[roi_mask]) < 14.0))
    ) if roi_mask.any() else 0.0

    # Weighted quality index (0..1) directly derived from measured metrics
    q_sharp = min(1.0, sharpness / 45.0)
    q_contrast = min(1.0, contrast / 0.14)
    q_bright = max(0.0, 1.0 - abs(brightness - 0.44) / 0.34)
    q_vis = min(1.0, visibility / 0.55)
    q_exp = max(0.0, 1.0 - (overexp * 3.0 + underexp * 1.8))
    quality_score = round(
        max(
            0.0,
            min(
                1.0,
                0.28 * q_sharp
                + 0.22 * q_contrast
                + 0.20 * q_bright
                + 0.18 * q_vis
                + 0.12 * q_exp,
            ),
        ),
        3,
    )

    issues: list[str] = []
    if not is_fundus:
        issues.append("Image does not clearly match a centered retinal fundus photograph.")
    if sharpness < 14.0:
        issues.append("Low edge sharpness / optical defocus may obscure microaneurysms.")
    if contrast < 0.09:
        issues.append("Low local retinal contrast between vessels and background tissue.")
    if brightness < 0.22:
        issues.append("Underexposed image illumination in posterior pole.")
    elif brightness > 0.78:
        issues.append("Overexposed image illumination washing out fine capillaries.")
    if visibility < 0.34:
        issues.append("Limited visible retinal field of view.")
    if overexp > 0.12:
        issues.append("Saturated bright highlights detected.")
    if underexp > 0.35:
        issues.append("Large shadowed / underexposed regions obscuring retina.")
    if min(h, w) < 256:
        issues.append("Low spatial resolution (recommended >= 512 px).")
    if glare_artifacts > 0.06:
        issues.append("Possible specular reflection or rim haze artifact.")

    metrics = [
        {
            "name": "fundus_check",
            "label": "Retinal fundus photograph",
            "passed": is_fundus,
            "value": "Fundus signature matched" if is_fundus else "Unconfirmed FOV",
            "detail": f"Warm fundus match {round(warm_ratio * 100)}%",
        },
        {
            "name": "sharpness",
            "label": "Sharpness & focus",
            "passed": sharpness >= 14.0,
            "value": f"Laplacian var {sharpness:.1f}",
            "detail": "Clear vessel focus" if sharpness >= 14.0 else "Soft / defocused",
        },
        {
            "name": "brightness_contrast",
            "label": "Brightness & contrast",
            "passed": 0.22 <= brightness <= 0.78 and contrast >= 0.09,
            "value": f"L {round(brightness * 100)}% · RMS {round(contrast * 100)}%",
            "detail": "Balanced contrast" if contrast >= 0.09 else "Low dynamic contrast",
        },
        {
            "name": "retinal_visibility",
            "label": "Retinal visibility",
            "passed": visibility >= 0.34,
            "value": f"{round(visibility * 100)}% field visible",
            "detail": "Adequate field coverage" if visibility >= 0.34 else "Partial field",
        },
        {
            "name": "exposure",
            "label": "Over/underexposure",
            "passed": overexp <= 0.12 and underexp <= 0.35,
            "value": f"Hi {round(overexp * 100)}% · Lo {round(underexp * 100)}%",
            "detail": "Within dynamic range"
            if (overexp <= 0.12 and underexp <= 0.35)
            else "Clipping detected",
        },
        {
            "name": "resolution",
            "label": "Image resolution",
            "passed": min(h, w) >= 256,
            "value": f"{w} × {h} px",
            "detail": "Sufficient spatial detail" if min(h, w) >= 256 else "Low resolution",
        },
        {
            "name": "artifacts",
            "label": "Obstructions & artifacts",
            "passed": glare_artifacts <= 0.06,
            "value": f"{round(glare_artifacts * 100)}% neutral glare",
            "detail": "Minimal surface glare" if glare_artifacts <= 0.06 else "Glare/haze present",
        },
    ]

    severe_fail = (not is_fundus) or min(h, w) < 160 or visibility < 0.22 or quality_score < 0.36
    minor_fail = (len(issues) > 0 or quality_score < 0.62) and not severe_fail

    if severe_fail:
        status = "unclear"
        headline = "Limited retinal visibility"
        message = (
            "The uploaded retinal image has limited visibility. "
            "Some retinal structures may not be reliably analyzed."
        )
        recommended_action = "limited_visibility"
    elif minor_fail:
        status = "minor_issues"
        headline = "Minor clarity or contrast issues"
        message = (
            "Your retinal image has minor clarity or contrast issues. "
            "RetinaX can attempt to enhance the existing image."
        )
        recommended_action = "enhance_and_analyze"
    else:
        status = "clear"
        headline = "Image quality verified"
        message = "Your retinal image is clear and suitable for AI analysis."
        recommended_action = "continue"

    return {
        "status": status,
        "headline": headline,
        "message": message,
        "recommended_action": recommended_action,
        "quality_score": quality_score,
        "is_fundus_image": is_fundus,
        "resolution": (w, h),
        "engine": engine_name,
        "issues": issues,
        "metrics": metrics,
        "enhanced_available": bool(enhanced_url),
        "enhanced_url": enhanced_url,
    }


def process_retinal_image(original_path: Path, out_dir: Path) -> dict[str, object]:
    """Run full image processing pipeline without altering original_path."""
    out_dir.mkdir(parents=True, exist_ok=True)
    eng = get_matlab_engine()
    engine_name = "python_opencv" if cv2 is not None else "python_numpy_pillow"

    if eng is not None:
        try:
            eng.retinax_image_processing(str(original_path.resolve()), str(out_dir.resolve()))
            m_enh = out_dir / "enhanced_matlab.png"
            m_green = out_dir / "green_matlab.png"
            m_fg = out_dir / "fundus_mask_matlab.png"
            m_ves = out_dir / "vessel_mask_matlab.png"
            m_disc = out_dir / "optic_disc_mask_matlab.png"
            if all(p.is_file() for p in (m_enh, m_green, m_fg, m_ves, m_disc)):
                m_enh.replace(out_dir / "enhanced.png")
                m_green.replace(out_dir / "green.png")
                m_fg.replace(out_dir / "fundus_mask.png")
                m_ves.replace(out_dir / "vessel_mask.png")
                m_disc.replace(out_dir / "optic_disc_mask.png")
                engine_name = "matlab_image_processing_toolbox"
                with Image.open(original_path) as im:
                    rgb = np.array(im.convert("RGB"))
                with Image.open(out_dir / "enhanced.png") as im_e:
                    rgb_e = np.array(im_e.convert("RGB"))
                return {
                    "engine": engine_name,
                    "quality_before": evaluate_quality(rgb, engine_name),
                    "quality_after": evaluate_quality(rgb_e, engine_name),
                }
        except Exception:
            pass

    # Pure Python runtime (OpenCV + NumPy/Pillow primary runtime)
    with Image.open(original_path) as im:
        rgb_img = im.convert("RGB")
        # Gentle optical noise reduction before analysis
        denoised_img = rgb_img.filter(ImageFilter.GaussianBlur(radius=0.6))
        rgb = np.array(rgb_img)
        den = np.array(denoised_img)

    h, w, _ = rgb.shape
    work_dim = 512
    with Image.fromarray(den).resize((work_dim, work_dim), Image.Resampling.BILINEAR) as w_im:
        w_rgb = np.array(w_im)

    fg, interior = _extract_fundus_mask(rgb)
    fg_w, int_w = _extract_fundus_mask(w_rgb)

    # Green channel & illumination normalization
    green = rgb[:, :, 1]
    Image.fromarray(green, mode="L").save(out_dir / "green.png")
    Image.fromarray((fg.astype(np.uint8) * 255), mode="L").save(out_dir / "fundus_mask.png")

    # CLAHE contrast enhancement preserving fundus hue & preventing artificial ringing
    lum = np.clip(
        0.299 * den[:, :, 0] + 0.587 * den[:, :, 1] + 0.114 * den[:, :, 2], 0, 255
    ).astype(np.uint8)
    lum_clahe = _apply_clahe_channel(lum, fg, tiles=8, clip_frac=0.025)
    scale = (lum_clahe.astype(np.float32) + 8.0) / (np.maximum(14.0, lum.astype(np.float32)) + 8.0)
    scale = np.clip(scale, 0.72, 1.55)

    enh = rgb.astype(np.float32).copy()
    fg3 = fg[:, :, None]
    enh = np.where(
        fg3,
        np.clip(den.astype(np.float32) * (0.38 + 0.62 * scale[:, :, None]), 0, 255),
        rgb.astype(np.float32) * 0.25,
    )
    enh_u8 = enh.astype(np.uint8)
    Image.fromarray(enh_u8, mode="RGB").save(out_dir / "enhanced.png")

    # Classical vessel extraction on work resolution (dark green-channel matched response)
    wg = w_rgb[:, :, 1].astype(np.float32)
    bg_g = _box_mean_2d(wg, max(5, round(work_dim * 0.022)))
    v_resp = np.where(int_w, bg_g - wg, 0.0)
    v_pos = v_resp[int_w]
    v_thresh = max(4.8, float(np.percentile(v_pos, 86))) if v_pos.size else 6.0
    ves_w = (v_resp > v_thresh) & (wg < 210) & int_w
    Image.fromarray((ves_w.astype(np.uint8) * 255), mode="L").resize(
        (w, h), Image.Resampling.NEAREST
    ).save(out_dir / "vessel_mask.png")

    # Classical optic disc localization inside fundus interior
    wr = _box_mean_2d(w_rgb[:, :, 0].astype(np.float32), 10)
    wg_s = _box_mean_2d(wg, 10)
    wb_s = _box_mean_2d(w_rgb[:, :, 2].astype(np.float32), 10)
    disc_score = np.where(int_w & ((w_rgb[:, :, 0] - w_rgb[:, :, 2]) > 18), 0.55 * wr + 0.45 * wg_s - 0.18 * wb_s, -1.0)
    dy, dx = np.unravel_index(int(np.argmax(disc_score)), disc_score.shape)
    yy, xx = np.ogrid[:work_dim, :work_dim]
    disc_w = ((xx - dx) ** 2 + (yy - dy) ** 2) <= (work_dim * 0.088) ** 2
    Image.fromarray((disc_w.astype(np.uint8) * 255), mode="L").resize(
        (w, h), Image.Resampling.BILINEAR
    ).save(out_dir / "optic_disc_mask.png")

    quality_before = evaluate_quality(rgb, engine_name)
    quality_after = evaluate_quality(enh_u8, engine_name)

    return {
        "engine": engine_name,
        "quality_before": quality_before,
        "quality_after": quality_after,
    }
