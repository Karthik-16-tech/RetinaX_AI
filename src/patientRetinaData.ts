import { drawFittedImage } from "./retinalFilters";
import sampleAtlas from "./analysis-example.png";

export type StructureId =
  | "complete"
  | "optic-disc"
  | "vessels"
  | "microaneurysms"
  | "exudates"
  | "hemorrhages"
  | "neovascularization";

export type StudioMode = "your-retina" | "educational";

export const structureTagMap: Record<StructureId, number> = {
  complete: -1,
  "optic-disc": 1,
  vessels: 2,
  microaneurysms: 3,
  exudates: 4,
  hemorrhages: 5,
  neovascularization: 6,
};

export type PatientMasks = {
  opticDiscMask?: string;
  vesselMask?: string;
  lesions?: { label: { en: string }; mask: string }[];
};

export type PatientRetinaCloud = {
  count: number;
  flatPos: Float32Array;
  curvedPos: Float32Array;
  origColor: Float32Array;
  featureTag: Float32Array;
  seed: Float32Array;
  centroids: Record<number, [number, number]>;
  detectedInScan: Record<number, boolean>;
  hasClinicalMasks: boolean;
};

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

function readMaskBuffer(
  img: HTMLImageElement,
  grid: number,
  isDemoAtlas = false,
): Uint8ClampedArray {
  const c = document.createElement("canvas");
  c.width = c.height = grid;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, grid, grid);
  if (isDemoAtlas) {
    ctx.drawImage(img, 337, 474, 254, 254, 0, 0, grid, grid);
  } else {
    drawFittedImage(ctx, img, grid);
  }
  return ctx.getImageData(0, 0, grid, grid).data;
}

function findLesionMask(
  lesions: PatientMasks["lesions"],
  pattern: RegExp,
): string | undefined {
  return lesions?.find((l) => pattern.test(l.label.en))?.mask;
}

/**
 * Sample patient fundus image & segmentation masks into GPU-ready particle buffers
 * retaining exact original pixel colors and structural feature tags.
 */
export async function buildPatientRetinaCloud(
  originalUrl: string | undefined,
  masks: PatientMasks | undefined,
  mode: StudioMode,
  grid: number,
): Promise<PatientRetinaCloud> {
  const useDemoSample = !originalUrl;
  const baseImg = await loadImg(originalUrl || sampleAtlas);

  const c = document.createElement("canvas");
  c.width = c.height = grid;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#04070f";
  ctx.fillRect(0, 0, grid, grid);

  if (useDemoSample) {
    ctx.drawImage(baseImg, 520, 132, 254, 254, 0, 0, grid, grid);
  } else {
    drawFittedImage(ctx, baseImg, grid);
  }
  const pixels = ctx.getImageData(0, 0, grid, grid).data;

  // Blurred image for local vessel / optic-disc extraction when clinical masks aren't provided
  const blurC = document.createElement("canvas");
  blurC.width = blurC.height = grid;
  const bctx = blurC.getContext("2d")!;
  bctx.filter = `blur(${Math.max(4, Math.round(grid * 0.028))}px)`;
  bctx.drawImage(c, 0, 0);
  const bg = bctx.getImageData(0, 0, grid, grid).data;

  // Load any clinical masks provided by backend
  const hasClinicalMasks = Boolean(
    masks?.opticDiscMask || masks?.vesselMask || masks?.lesions?.length,
  );
  const discPixels = masks?.opticDiscMask
    ? readMaskBuffer(await loadImg(masks.opticDiscMask), grid)
    : null;
  const vesselPixels = masks?.vesselMask
    ? readMaskBuffer(await loadImg(masks.vesselMask), grid)
    : useDemoSample
      ? readMaskBuffer(baseImg, grid, true)
      : null;

  const maMaskUrl = findLesionMask(masks?.lesions, /microaneurysm/i);
  const exMaskUrl = findLesionMask(masks?.lesions, /exudate/i);
  const heMaskUrl = findLesionMask(masks?.lesions, /hemorrhage/i);
  const neoMaskUrl = findLesionMask(masks?.lesions, /neovascular/i);

  const maPixels = maMaskUrl
    ? readMaskBuffer(await loadImg(maMaskUrl), grid)
    : null;
  const exPixels = exMaskUrl
    ? readMaskBuffer(await loadImg(exMaskUrl), grid)
    : null;
  const hePixels = heMaskUrl
    ? readMaskBuffer(await loadImg(heMaskUrl), grid)
    : null;
  const neoPixels = neoMaskUrl
    ? readMaskBuffer(await loadImg(neoMaskUrl), grid)
    : null;

  const maxPts = grid * grid;
  const flatArr: number[] = [];
  const curvedArr: number[] = [];
  const origArr: number[] = [];
  const tagArr: number[] = [];
  const seedArr: number[] = [];

  const sums: Record<number, { x: number; y: number; n: number }> = {
    1: { x: 0, y: 0, n: 0 },
    2: { x: 0, y: 0, n: 0 },
    3: { x: 0, y: 0, n: 0 },
    4: { x: 0, y: 0, n: 0 },
    5: { x: 0, y: 0, n: 0 },
    6: { x: 0, y: 0, n: 0 },
  };
  const detectedInScan: Record<number, boolean> = {
    1: false,
    2: false,
    3: false,
    4: false,
    5: false,
    6: false,
  };

  const half = grid / 2;
  const inv = 1 / (half * 1.04);
  const edgePad = Math.max(4, Math.round(grid * 0.04));
  const diagPad = Math.round(edgePad * 0.65);

  // Flood-fill from canvas perimeter to remove external photo borders / white frames / dark bezels
  const outside = new Uint8Array(grid * grid);
  const queue = new Int32Array(grid * grid);
  let qHead = 0,
    qTail = 0;

  const isExteriorPixel = (idx: number) => {
    const p = idx * 4;
    const r = pixels[p],
      g = pixels[p + 1],
      b = pixels[p + 2];
    const sum = r + g + b;
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    const isWarmFundus = r > 56 && r - b > 18;
    return !isWarmFundus && (sum < 105 || r < 52 || spread < 38);
  };

  const trySeed = (idx: number) => {
    if (!outside[idx] && isExteriorPixel(idx)) {
      outside[idx] = 1;
      queue[qTail++] = idx;
    }
  };

  for (let x = 0; x < grid; x++) {
    trySeed(x);
    trySeed((grid - 1) * grid + x);
  }
  for (let y = 1; y < grid - 1; y++) {
    trySeed(y * grid);
    trySeed(y * grid + (grid - 1));
  }
  while (qHead < qTail) {
    const cur = queue[qHead++];
    const cx = cur % grid;
    const cy = (cur - cx) / grid;
    if (cx > 0) trySeed(cur - 1);
    if (cx < grid - 1) trySeed(cur + 1);
    if (cy > 0) trySeed(cur - grid);
    if (cy < grid - 1) trySeed(cur + grid);
  }

  const fg = new Uint8Array(grid * grid);
  for (let i = 0; i < fg.length; i++) {
    if (outside[i]) continue;
    const p = i * 4;
    if (pixels[p] > 42 && pixels[p] + pixels[p + 1] + pixels[p + 2] > 76) {
      fg[i] = 1;
    }
  }

  // Estimate bright optic disc center strictly inside foreground fundus interior
  let discCx = 0.42,
    discCy = 0.04;
  if (!discPixels) {
    let bestScore = -1;
    const margin = Math.round(grid * 0.14);
    for (let y = margin; y < grid - margin; y += 2) {
      for (let x = margin; x < grid - margin; x += 2) {
        const pix = y * grid + x;
        if (!fg[pix] || outside[pix]) continue;
        const i = pix * 4;
        if (pixels[i] - pixels[i + 2] < 24) continue;
        const score = bg[i] * 0.55 + bg[i + 1] * 0.45 - bg[i + 2] * 0.2;
        if (score > bestScore) {
          bestScore = score;
          discCx = (x / grid) * 2 - 1;
          discCy = 1 - (y / grid) * 2;
        }
      }
    }
  }

  const interior = new Uint8Array(grid * grid);
  for (let py = edgePad; py < grid - edgePad; py++) {
    for (let px = edgePad; px < grid - edgePad; px++) {
      const idx = py * grid + px;
      if (
        fg[idx] &&
        fg[idx - edgePad] &&
        fg[idx + edgePad] &&
        fg[idx - edgePad * grid] &&
        fg[idx + edgePad * grid] &&
        fg[idx - diagPad - diagPad * grid] &&
        fg[idx + diagPad - diagPad * grid] &&
        fg[idx - diagPad + diagPad * grid] &&
        fg[idx + diagPad + diagPad * grid]
      ) {
        interior[idx] = 1;
      }
    }
  }

  for (let py = 0; py < grid; py++) {
    for (let px = 0; px < grid; px++) {
      const pixIdx = py * grid + px;
      if (!fg[pixIdx]) continue;
      const i = pixIdx * 4;
      const r = pixels[i],
        g = pixels[i + 1],
        b = pixels[i + 2];

      const jx = (Math.random() - 0.5) * 0.55;
      const jy = (Math.random() - 0.5) * 0.55;
      const x = (px + jx - half) * inv;
      const y = (half - (py + jy)) * inv;
      const r2 = x * x + y * y;
      if (r2 >= 0.85) continue;

      const z = -Math.sqrt(Math.max(0, 0.94 * 0.94 - r2));
      let tag = 0;

      const insideMargin = interior[pixIdx] === 1;

      // Priority order: lesions -> optic disc -> vessels -> background
      if (neoPixels && neoPixels[i] > 110) {
        tag = 6;
        detectedInScan[6] = true;
      } else if (hePixels && hePixels[i] > 110) {
        tag = 5;
        detectedInScan[5] = true;
      } else if (exPixels && exPixels[i] > 110) {
        tag = 4;
        detectedInScan[4] = true;
      } else if (maPixels && maPixels[i] > 110) {
        tag = 3;
        detectedInScan[3] = true;
      } else if (discPixels && discPixels[i] > 110) {
        tag = 1;
        detectedInScan[1] = true;
      } else if (vesselPixels && vesselPixels[i] > 95) {
        tag = 2;
        detectedInScan[2] = true;
      } else if (!hasClinicalMasks && insideMargin) {
        // Real vessel extraction from patient green channel + optic disc proximity
        const gDiff = bg[i + 1] - g;
        const distToDisc = Math.hypot(x - discCx, y - discCy);
        if (distToDisc < 0.175 && r > 145 && g > 95) {
          tag = 1;
          detectedInScan[1] = true;
        } else if (gDiff > 5.5 && gDiff < 62 && pixels[i + 1] < 210) {
          tag = 2;
          detectedInScan[2] = true;
        }
      }

      // Educational illustrative lesion placement ONLY when Educational View is selected
      if (mode === "educational" && tag === 0 && insideMargin) {
        // Illustrative educational loci across macula / arcades
        const ex1 = Math.hypot(x + 0.34, y - 0.24);
        const ex2 = Math.hypot(x + 0.22, y - 0.18);
        const ma1 = Math.hypot(x + 0.16, y - 0.09);
        const ma2 = Math.hypot(x - 0.08, y + 0.24);
        const he1 = Math.hypot(x + 0.19, y + 0.17);
        const he2 = Math.hypot(x - 0.12, y - 0.31);
        const neoD = Math.hypot(x - (discCx - 0.18), y - (discCy - 0.22));
        const neoBranch =
          neoD < 0.21 &&
          Math.abs(Math.sin((x - discCx) * 28 + (y - discCy) * 24)) > 0.72;

        if (neoBranch) tag = 6;
        else if (he1 < 0.075 || he2 < 0.065) tag = 5;
        else if (ex1 < 0.07 || ex2 < 0.055) tag = 4;
        else if (ma1 < 0.032 || ma2 < 0.028) tag = 3;
      }

      flatArr.push(x * 1.04, y * 1.04, 0);
      curvedArr.push(x, y, z);
      origArr.push(r / 255, g / 255, b / 255);
      tagArr.push(tag);
      seedArr.push(Math.random());

      if (tag > 0 && sums[tag]) {
        sums[tag].x += x;
        sums[tag].y += y;
        sums[tag].n++;
      }
    }
  }

  // Add subtle optic-nerve connection particles behind disc center for Optic Disc view
  const dInfo = sums[1];
  const dcx = dInfo.n ? dInfo.x / dInfo.n : discCx;
  const dcy = dInfo.n ? dInfo.y / dInfo.n : discCy;
  const dcz = -Math.sqrt(Math.max(0.05, 0.94 * 0.94 - dcx * dcx - dcy * dcy));
  for (let k = 0; k < Math.min(700, Math.round(maxPts * 0.015)); k++) {
    const t = Math.random();
    const ang = Math.random() * Math.PI * 2;
    const rad = 0.065 + 0.025 * (1 - t);
    const nx = dcx + Math.cos(ang) * rad;
    const ny = dcy + Math.sin(ang) * rad;
    const nz = dcz - 0.04 - t * 0.28;
    flatArr.push(nx * 1.04, ny * 1.04, -t * 0.05);
    curvedArr.push(nx, ny, nz);
    origArr.push(0.95, 0.88, 0.62);
    tagArr.push(1);
    seedArr.push(Math.random());
  }

  const centroids: Record<number, [number, number]> = {
    1: [dcx, dcy],
    2: [0, 0],
    3: sums[3].n ? [sums[3].x / sums[3].n, sums[3].y / sums[3].n] : [-0.14, 0.09],
    4: sums[4].n ? [sums[4].x / sums[4].n, sums[4].y / sums[4].n] : [-0.3, 0.22],
    5: sums[5].n ? [sums[5].x / sums[5].n, sums[5].y / sums[5].n] : [-0.18, -0.18],
    6: sums[6].n
      ? [sums[6].x / sums[6].n, sums[6].y / sums[6].n]
      : [dcx - 0.18, dcy - 0.2],
  };

  return {
    count: tagArr.length,
    flatPos: new Float32Array(flatArr),
    curvedPos: new Float32Array(curvedArr),
    origColor: new Float32Array(origArr),
    featureTag: new Float32Array(tagArr),
    seed: new Float32Array(seedArr),
    centroids,
    detectedInScan,
    hasClinicalMasks,
  };
}

/**
 * Compute target particle RGB array for a given active retinal structure.
 */
export function computeStructureColors(
  origColor: Float32Array,
  featureTag: Float32Array,
  active: StructureId,
): Float32Array {
  const out = new Float32Array(origColor.length);
  const activeTag = structureTagMap[active];

  for (let i = 0; i < featureTag.length; i++) {
    const t = featureTag[i];
    const p = i * 3;
    const r = origColor[p],
      g = origColor[p + 1],
      b = origColor[p + 2];

    if (active === "complete") {
      out[p] = r;
      out[p + 1] = g;
      out[p + 2] = b;
      continue;
    }

    if (active === "vessels") {
      if (t === 2) {
        // Deep black vessels for razor-sharp clinical contrast
        out[p] = 0.025;
        out[p + 1] = 0.035;
        out[p + 2] = 0.075;
      } else {
        // Soft light silver-grey remaining retina
        const lum = r * 0.299 + g * 0.587 + b * 0.114;
        const s = 0.72 + lum * 0.24;
        out[p] = s * 0.94;
        out[p + 1] = s * 0.96;
        out[p + 2] = Math.min(1, s * 1.0);
      }
      continue;
    }

    if (active === "optic-disc") {
      if (t === 1) {
        // Original yellowish-white optic disc luminosity preserved & boosted
        out[p] = Math.min(1, Math.max(0.92, r * 1.12));
        out[p + 1] = Math.min(1, Math.max(0.86, g * 1.14));
        out[p + 2] = Math.min(1, Math.max(0.56, b * 1.05));
      } else {
        // Softly dimmed original biological retina colors (not monochrome infrared)
        out[p] = r * 0.56;
        out[p + 1] = g * 0.54;
        out[p + 2] = b * 0.56;
      }
      continue;
    }

    if (active === "neovascularization") {
      if (t === 6) {
        // Distinct violet abnormal new vessels
        out[p] = 0.62;
        out[p + 1] = 0.24;
        out[p + 2] = 0.98;
      } else if (t === 2) {
        // Normal vessels rendered dark black for contrast against violet neovascularization
        out[p] = 0.03;
        out[p + 1] = 0.04;
        out[p + 2] = 0.09;
      } else {
        // Subtle warm-silver retinal tissue so both black & violet networks stand out
        const lum = r * 0.299 + g * 0.587 + b * 0.114;
        const base = 0.66 + lum * 0.22;
        out[p] = base * 0.78 + r * 0.22;
        out[p + 1] = base * 0.78 + g * 0.22;
        out[p + 2] = base * 0.8 + b * 0.2;
      }
      continue;
    }

    if (t === activeTag) {
      if (active === "microaneurysms") {
        // Small deep-red particle clusters
        out[p] = 0.82;
        out[p + 1] = 0.06;
        out[p + 2] = 0.09;
      } else if (active === "exudates") {
        // Yellow and golden-white particles
        out[p] = 1.0;
        out[p + 1] = 0.9;
        out[p + 2] = 0.24;
      } else if (active === "hemorrhages") {
        // Dark-red and maroon particles
        out[p] = 0.48;
        out[p + 1] = 0.03;
        out[p + 2] = 0.06;
      }
    } else {
      // Softly dimmed original biological retina colors instead of monochrome greyscale
      const dim = active === "hemorrhages" ? 0.64 : 0.54;
      out[p] = r * dim;
      out[p + 1] = g * dim;
      out[p + 2] = b * dim;
    }
  }

  return out;
}

/**
 * Build illustrative 3D particle capillary segment with a focal bulge for Microaneurysms educational zoom.
 */
export function buildCapillaryBulgeGeometry(): {
  positions: Float32Array;
  colors: Float32Array;
  seeds: Float32Array;
} {
  const count = 2400;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const seeds = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const t = (i / count) * 2 - 1;
    const ang = Math.random() * Math.PI * 2;
    const x = t * 0.42;
    const baseY = 0.05 * Math.sin(t * 2.5);
    // Focal capillary-wall aneurysm bulge near center
    const bulgeDist = Math.abs(t - 0.05);
    const isBulge = bulgeDist < 0.18;
    const rad = isBulge
      ? 0.025 + 0.078 * Math.exp(-Math.pow((t - 0.05) / 0.09, 2))
      : 0.022;
    const y = baseY + (isBulge ? 0.045 * Math.exp(-Math.pow((t - 0.05) / 0.1, 2)) : 0) + Math.cos(ang) * rad * (0.7 + 0.3 * Math.random());
    const z = 0.28 + Math.sin(ang) * rad * (0.7 + 0.3 * Math.random());

    const p = i * 3;
    positions[p] = x;
    positions[p + 1] = y;
    positions[p + 2] = z;

    if (isBulge && bulgeDist < 0.14) {
      // Deep-red microaneurysm sac
      colors[p] = 0.78;
      colors[p + 1] = 0.08;
      colors[p + 2] = 0.11;
    } else {
      // Dark capillary vessel wall
      colors[p] = 0.08;
      colors[p + 1] = 0.1;
      colors[p + 2] = 0.16;
    }
    seeds[i] = Math.random();
  }

  return { positions, colors, seeds };
}
