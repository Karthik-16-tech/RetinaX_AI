export type RetinalFindingKey =
  | "opticDisc"
  | "vessels"
  | "microaneurysms"
  | "exudates"
  | "hemorrhages"
  | "neovascularization";

export type LayerToggleState = readonly boolean[];

/**
 * Compute foreground mask & blurred reference for fast client-side retinal visual previews.
 */
function buildWorkingBuffers(ctx: CanvasRenderingContext2D, work: number) {
  const src = document.createElement("canvas");
  src.width = src.height = work;
  const sctx = src.getContext("2d")!;
  sctx.drawImage(ctx.canvas, 0, 0, work, work);
  const raw = sctx.getImageData(0, 0, work, work);

  const blur = document.createElement("canvas");
  blur.width = blur.height = work;
  const bctx = blur.getContext("2d")!;
  bctx.filter = "blur(9px)";
  bctx.drawImage(src, 0, 0);
  const bg = bctx.getImageData(0, 0, work, work);

  const d = raw.data;
  const fg = new Uint8Array(work * work);
  for (let i = 0; i < fg.length; i++) {
    const p = i * 4;
    if (d[p] + d[p + 1] + d[p + 2] > 84) fg[i] = 1;
  }
  const margin = Math.max(10, Math.round(work * 0.038));
  const interior = new Uint8Array(work * work);
  const diag = Math.round(margin * 0.6);
  for (let y = margin; y < work - margin; y++) {
    for (let x = margin; x < work - margin; x++) {
      const idx = y * work + x;
      if (
        fg[idx] &&
        fg[idx - margin] &&
        fg[idx + margin] &&
        fg[idx - margin * work] &&
        fg[idx + margin * work] &&
        fg[idx - diag - diag * work] &&
        fg[idx + diag - diag * work] &&
        fg[idx - diag + diag * work] &&
        fg[idx + diag + diag * work]
      ) {
        interior[idx] = 1;
      }
    }
  }
  return { src, sctx, raw, bg, fg, interior };
}

/**
 * Paint client-side illustrative vessel segmentation or multi-layer lesion overlay
 * directly onto the provided canvas context.
 */
export function paintLocalLayer(
  ctx: CanvasRenderingContext2D,
  size: number,
  mode: "vessel" | "overlay",
  layers: LayerToggleState = [true, true, true, true, true, true],
  work = 512,
) {
  const { src, sctx, raw, bg, interior } = buildWorkingBuffers(ctx, work);
  const out = sctx.createImageData(work, work);
  const d = raw.data,
    b = bg.data,
    o = out.data;

  const showDisc = layers[0] ?? true;
  const showVessels = layers[1] ?? true;
  const showMa = layers[2] ?? true;
  const showExudates = layers[3] ?? true;
  const showHemo = layers[4] ?? true;
  const showNeo = layers[5] ?? true;

  for (let i = 0; i < interior.length; i++) {
    const p = i * 4;
    if (!interior[i]) {
      if (mode === "vessel") {
        o[p] = 5;
        o[p + 1] = 7;
        o[p + 2] = 18;
        o[p + 3] = 255;
      } else {
        o[p] = d[p];
        o[p + 1] = d[p + 1];
        o[p + 2] = d[p + 2];
        o[p + 3] = 255;
      }
      continue;
    }

    const gDiff = b[p + 1] - d[p + 1];
    const rDiff = b[p] - d[p];
    const lDiff =
      d[p] * 0.4 +
      d[p + 1] * 0.5 +
      d[p + 2] * 0.1 -
      (b[p] * 0.4 + b[p + 1] * 0.5 + b[p + 2] * 0.1);

    if (mode === "vessel") {
      const v = Math.max(0, Math.min(255, (gDiff - 4) * 7.5));
      const clean = v > 16 ? Math.min(255, Math.pow(v / 255, 0.78) * 255) : 0;
      o[p] = Math.round(5 + clean * 0.96);
      o[p + 1] = Math.round(7 + clean * 0.97);
      o[p + 2] = Math.round(18 + clean * 0.93);
      o[p + 3] = 255;
      continue;
    }

    let r = d[p],
      g = d[p + 1],
      bl = d[p + 2];

    if (showDisc && d[p] > 208 && d[p + 1] > 152 && d[p + 2] > 74 && lDiff > 6) {
      const a = 0.42;
      r = r + a * (54 - r);
      g = g + a * (90 - g);
      bl = bl + a * (255 - bl);
    } else if (showExudates && lDiff > 16 && d[p] > d[p + 2] + 25) {
      const a = Math.min(0.78, (lDiff - 14) / 34);
      r = r + a * (255 - r);
      g = g + a * (204 - g);
      bl = bl + a * (0 - bl);
    } else if (showHemo && rDiff > 14 && gDiff > 18) {
      const a = Math.min(0.68, (rDiff - 12) / 30);
      r = r + a * (239 - r);
      g = g + a * (40 - g);
      bl = bl + a * (28 - bl);
    } else if (showMa && gDiff > 15 && rDiff > 6 && rDiff <= 14) {
      const a = Math.min(0.66, (gDiff - 14) / 26);
      r = r + a * (0 - r);
      g = g + a * (216 - g);
      bl = bl + a * (237 - bl);
    } else if (showNeo && gDiff > 11 && lDiff < -12 && d[p] > 120) {
      const a = 0.48;
      r = r + a * (155 - r);
      g = g + a * (72 - g);
      bl = bl + a * (255 - bl);
    } else if (showVessels && gDiff > 11) {
      const a = Math.min(0.55, (gDiff - 10) / 34);
      r = r + a * (81 - r);
      g = g + a * (135 - g);
      bl = bl + a * (210 - bl);
    }

    o[p] = Math.round(r);
    o[p + 1] = Math.round(g);
    o[p + 2] = Math.round(bl);
    o[p + 3] = 255;
  }

  sctx.putImageData(out, 0, 0);
  ctx.clearRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(src, 0, 0, size, size);
}

/**
 * Apply 5-tap spatial denoising and tile-based 8x8 CLAHE enhancement in-place.
 */
export function applyClaheToCanvas(
  ctx: CanvasRenderingContext2D,
  size: number,
) {
  const raw = ctx.getImageData(0, 0, size, size);
  const d = raw.data;

  const den = new Uint8ClampedArray(d.length);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      if (x === 0 || y === 0 || x === size - 1 || y === size - 1) {
        den[i] = d[i];
        den[i + 1] = d[i + 1];
        den[i + 2] = d[i + 2];
        den[i + 3] = 255;
        continue;
      }
      const l = i - 4,
        r = i + 4,
        u = i - size * 4,
        dn = i + size * 4;
      for (let c0 = 0; c0 < 3; c0++) {
        den[i + c0] = Math.round(
          (d[i + c0] * 4 + d[l + c0] + d[r + c0] + d[u + c0] + d[dn + c0]) /
            8,
        );
      }
      den[i + 3] = 255;
    }
  }

  const tiles = 8;
  const tw = size / tiles;
  const lum = new Uint8Array(size * size);
  const fg = new Uint8Array(size * size);
  for (let p = 0; p < lum.length; p++) {
    const i = p * 4;
    if (den[i] + den[i + 1] + den[i + 2] > 36) fg[p] = 1;
    lum[p] = Math.min(
      255,
      Math.round(den[i] * 0.24 + den[i + 1] * 0.63 + den[i + 2] * 0.13),
    );
  }

  const cdfs: Uint8Array[] = [];
  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const hist = new Int32Array(256);
      let count = 0;
      const x0 = Math.floor(tx * tw),
        x1 = Math.floor((tx + 1) * tw);
      const y0 = Math.floor(ty * tw),
        y1 = Math.floor((ty + 1) * tw);
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const p = y * size + x;
          if (fg[p]) {
            hist[lum[p]]++;
            count++;
          }
        }
      }
      const lut = new Uint8Array(256);
      if (count < 25) {
        for (let b = 0; b < 256; b++) lut[b] = b;
        cdfs.push(lut);
        continue;
      }
      const clip = Math.max(2, Math.floor(count * 0.032));
      let excess = 0;
      for (let b = 0; b < 256; b++) {
        if (hist[b] > clip) {
          excess += hist[b] - clip;
          hist[b] = clip;
        }
      }
      const inc = Math.floor(excess / 256);
      const rem = excess % 256;
      for (let b = 0; b < 256; b++) hist[b] += inc + (b < rem ? 1 : 0);
      let acc = 0;
      for (let b = 0; b < 256; b++) {
        acc += hist[b];
        lut[b] = Math.min(255, Math.round((acc * 255) / count));
      }
      cdfs.push(lut);
    }
  }

  for (let y = 0; y < size; y++) {
    const fy = y / tw - 0.5;
    const ty0 = Math.max(0, Math.min(tiles - 1, Math.floor(fy)));
    const ty1 = Math.max(0, Math.min(tiles - 1, ty0 + 1));
    const wy = Math.max(0, Math.min(1, fy - ty0));
    for (let x = 0; x < size; x++) {
      const p = y * size + x;
      const i = p * 4;
      if (!fg[p]) {
        d[i] = den[i];
        d[i + 1] = den[i + 1];
        d[i + 2] = den[i + 2];
        continue;
      }
      const fx = x / tw - 0.5;
      const tx0 = Math.max(0, Math.min(tiles - 1, Math.floor(fx)));
      const tx1 = Math.max(0, Math.min(tiles - 1, tx0 + 1));
      const wx = Math.max(0, Math.min(1, fx - tx0));
      const v = lum[p];
      const c00 = cdfs[ty0 * tiles + tx0][v];
      const c10 = cdfs[ty0 * tiles + tx1][v];
      const c01 = cdfs[ty1 * tiles + tx0][v];
      const c11 = cdfs[ty1 * tiles + tx1][v];
      const top = c00 + wx * (c10 - c00);
      const bot = c01 + wx * (c11 - c01);
      const eq = top + wy * (bot - top);
      const blended = v * 0.34 + eq * 0.66;
      const scale = blended / Math.max(14, v);
      d[i] = Math.min(255, Math.round(den[i] * (0.45 + 0.55 * scale)));
      d[i + 1] = Math.min(255, Math.round(den[i + 1] * (0.28 + 0.72 * scale)));
      d[i + 2] = Math.min(255, Math.round(den[i + 2] * (0.42 + 0.58 * scale)));
    }
  }
  ctx.putImageData(raw, 0, 0);
}

/**
 * Draw an image scaled into a square canvas with dark background.
 */
export function drawFittedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  size: number,
) {
  const k = size / Math.max(img.width, img.height);
  const w = Math.round(img.width * k);
  const h = Math.round(img.height * k);
  ctx.fillStyle = "#060b16";
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
}
