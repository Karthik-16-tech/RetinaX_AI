import { applyClaheToCanvas, drawFittedImage } from "../retinalFilters";

export type QualityGrade = "clear" | "minor_issues" | "unclear";

export type QualityMetric = {
  name: string;
  label: string;
  passed: boolean;
  value: string;
  detail: string;
};

export type QualityAssessment = {
  analysis_id: string;
  eye_side: string;
  status: QualityGrade;
  headline: string;
  message: string;
  recommended_action: "continue" | "enhance_and_analyze" | "limited_visibility";
  quality_score: number | null;
  is_fundus_image: boolean;
  resolution: [number, number];
  engine: string;
  issues: string[];
  metrics: QualityMetric[];
  enhanced_available: boolean;
  enhanced_url?: string | null;
};

export type DetectedStructure = {
  id: string;
  label: string;
  source: "unet_model" | "image_processing_anatomy" | "unavailable";
  detected: boolean;
  mask_url?: string | null;
  overlay_url?: string | null;
  region_count?: number | null;
  confidence?: number | null;
  centroids: [number, number][];
  boundaries: [number, number][][];
  note: string;
};

export type ClassifyResult = {
  analysis_id: string;
  eye_side: string;
  configured: boolean;
  model_version: string;
  classification: string;
  icdr_grade?: number | null;
  referable_dr?: boolean | null;
  confidence?: number | null;
  uncertainty?: number | null;
  supported_categories: string[];
  quality_limitations: string[];
  engine: string;
};

export type SegmentResult = {
  analysis_id: string;
  eye_side: string;
  unet_configured: boolean;
  engine: string;
  combined_overlay_url?: string | null;
  structures: DetectedStructure[];
};

export type ExplainResult = {
  analysis_id: string;
  eye_side: string;
  configured: boolean;
  available: boolean;
  is_lesion_mask: boolean;
  disclaimer: string;
  heatmap_url?: string | null;
  overlay_url?: string | null;
  highlighted_regions: Record<string, number | string>[];
};

export type EyePipelineBundle = {
  eye_side: string;
  original_url: string;
  enhanced_url?: string | null;
  green_channel_url?: string | null;
  fundus_mask_url?: string | null;
  quality?: QualityAssessment | null;
  classification?: ClassifyResult | null;
  segmentation?: SegmentResult | null;
  explainability?: ExplainResult | null;
};

export type SimulinkStageMetric = {
  stage: string;
  ai_latency_s: number;
  conventional_latency_s: number;
};

export type TelemedicineBundle = {
  analysis_id: string;
  is_simulation: boolean;
  simulation_source: string;
  referral_id?: string | null;
  referral_status: string;
  specialist_review_status: "pending" | "reviewed";
  reviewer_name?: string | null;
  review_notes?: string | null;
  reviewed_at?: string | null;
  total_pipeline_delay_s: number;
  throughput_per_hour: number;
  network_latency_ms: number;
  stages: SimulinkStageMetric[];
};

export type BackendSessionState = {
  analysisId?: string;
  accessToken?: string;
  backendConnected: boolean;
  stageLabel: string;
  processing: boolean;
  eyes: Partial<Record<"right" | "left", EyePipelineBundle>>;
  telemedicine?: TelemedicineBundle | null;
  capabilities?: Record<string, unknown>;
};

const STORAGE_KEY = "retinax_backend_session_v1";

export function loadStoredSessionRefs(): {
  analysisId?: string;
  accessToken?: string;
} {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export function saveStoredSessionRefs(
  analysisId?: string,
  accessToken?: string,
) {
  try {
    if (!analysisId || !accessToken) {
      sessionStorage.removeItem(STORAGE_KEY);
      return;
    }
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ analysisId, accessToken }),
    );
  } catch {
    // Ignore storage quota issues in private browsing
  }
}

function authHeaders(token?: string): HeadersInit {
  return token ? { "X-Analysis-Token": token } : {};
}

async function evaluateLocalImageQuality(
  file: File,
  eyeSide: string,
  analysisId: string,
  useEnhanced = false,
): Promise<{
  quality: QualityAssessment;
  enhancedUrl?: string;
}> {
  const objUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = objUrl;
    });
    const natW = img.naturalWidth || 512;
    const natH = img.naturalHeight || 512;
    const size = 256;
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const ctx = c.getContext("2d")!;
    drawFittedImage(ctx, img, size);
    if (useEnhanced) {
      applyClaheToCanvas(ctx, size);
    }
    const enhancedUrl = useEnhanced ? c.toDataURL("image/png") : undefined;
    const data = ctx.getImageData(0, 0, size, size).data;

    let fgCount = 0;
    let warmCount = 0;
    let over = 0;
    let under = 0;
    let glare = 0;
    let sumL = 0;
    const lum = new Float32Array(size * size);
    const fg = new Uint8Array(size * size);

    for (let p = 0; p < lum.length; p++) {
      const i = p * 4;
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      lum[p] = l;
      const total = r + g + b;
      const spread = Math.max(r, g, b) - Math.min(r, g, b);
      const isWarm = r > 54 && r - b > 16;
      if (isWarm || (total > 105 && spread >= 32)) {
        fg[p] = 1;
        fgCount++;
        if (isWarm) warmCount++;
        sumL += l;
        if (l >= 245) over++;
        if (l <= 22) under++;
        if (l >= 238 && r - b < 14) glare++;
      }
    }

    const totalPx = size * size;
    const visibility = fgCount / totalPx;
    const warmRatio = warmCount / Math.max(1, fgCount);
    const isFundus = visibility >= 0.16 && warmRatio >= 0.55;
    const meanL = fgCount ? sumL / fgCount : 0;

    let varSum = 0;
    let lapSum = 0;
    let lapSqSum = 0;
    let lapN = 0;
    for (let y = 1; y < size - 1; y++) {
      for (let x = 1; x < size - 1; x++) {
        const p = y * size + x;
        if (!fg[p]) continue;
        const d = lum[p] - meanL;
        varSum += d * d;
        const lap =
          lum[p - size] + lum[p + size] + lum[p - 1] + lum[p + 1] - 4 * lum[p];
        lapSum += lap;
        lapSqSum += lap * lap;
        lapN++;
      }
    }
    const brightness = meanL / 255;
    const contrast = Math.sqrt(varSum / Math.max(1, fgCount)) / 255;
    const lapMean = lapN ? lapSum / lapN : 0;
    const sharpness = lapN ? Math.max(0, lapSqSum / lapN - lapMean * lapMean) : 0;
    const overPct = over / Math.max(1, fgCount);
    const underPct = under / Math.max(1, fgCount);
    const glarePct = glare / Math.max(1, fgCount);

    const score = Math.max(
      0,
      Math.min(
        1,
        0.28 * Math.min(1, sharpness / 45) +
          0.22 * Math.min(1, contrast / 0.14) +
          0.2 * Math.max(0, 1 - Math.abs(brightness - 0.44) / 0.34) +
          0.18 * Math.min(1, visibility / 0.55) +
          0.12 * Math.max(0, 1 - (overPct * 3 + underPct * 1.8)),
      ),
    );

    const issues: string[] = [];
    if (!isFundus)
      issues.push("Image does not clearly match a centered retinal fundus photograph.");
    if (sharpness < 14)
      issues.push("Low edge sharpness / optical defocus may obscure microaneurysms.");
    if (contrast < 0.09)
      issues.push("Low local retinal contrast between vessels and background tissue.");
    if (brightness < 0.22) issues.push("Underexposed illumination in posterior pole.");
    else if (brightness > 0.78)
      issues.push("Overexposed illumination washing out fine capillaries.");
    if (visibility < 0.34) issues.push("Limited visible retinal field of view.");
    if (Math.min(natW, natH) < 256)
      issues.push("Low spatial resolution (recommended >= 512 px).");
    if (glarePct > 0.06) issues.push("Possible specular reflection or rim haze artifact.");

    const severe =
      !isFundus || Math.min(natW, natH) < 160 || visibility < 0.22 || score < 0.36;
    const minor = (issues.length > 0 || score < 0.62) && !severe;

    const status: QualityGrade = severe
      ? "unclear"
      : minor
        ? "minor_issues"
        : "clear";

    return {
      enhancedUrl,
      quality: {
        analysis_id: analysisId,
        eye_side: eyeSide,
        status,
        headline:
          status === "clear"
            ? "Image quality verified"
            : status === "minor_issues"
              ? "Minor clarity or contrast issues"
              : "Limited retinal visibility",
        message:
          status === "clear"
            ? "Your retinal image is clear and suitable for AI analysis."
            : status === "minor_issues"
              ? "Your retinal image has minor clarity or contrast issues. RetinaX can attempt to enhance the existing image."
              : "The uploaded retinal image has limited visibility. Some retinal structures may not be reliably analyzed.",
        recommended_action:
          status === "clear"
            ? "continue"
            : status === "minor_issues"
              ? "enhance_and_analyze"
              : "limited_visibility",
        quality_score: Number(score.toFixed(3)),
        is_fundus_image: isFundus,
        resolution: [natW, natH],
        engine: "browser_canvas_offline",
        issues,
        metrics: [
          {
            name: "fundus_check",
            label: "Retinal fundus photograph",
            passed: isFundus,
            value: isFundus ? "Fundus signature matched" : "Unconfirmed FOV",
            detail: `Warm fundus match ${Math.round(warmRatio * 100)}%`,
          },
          {
            name: "sharpness",
            label: "Sharpness & focus",
            passed: sharpness >= 14,
            value: `Laplacian var ${sharpness.toFixed(1)}`,
            detail: sharpness >= 14 ? "Clear vessel focus" : "Soft / defocused",
          },
          {
            name: "brightness_contrast",
            label: "Brightness & contrast",
            passed: brightness >= 0.22 && brightness <= 0.78 && contrast >= 0.09,
            value: `L ${Math.round(brightness * 100)}% · RMS ${Math.round(contrast * 100)}%`,
            detail: contrast >= 0.09 ? "Balanced contrast" : "Low dynamic contrast",
          },
          {
            name: "retinal_visibility",
            label: "Retinal visibility",
            passed: visibility >= 0.34,
            value: `${Math.round(visibility * 100)}% field visible`,
            detail: visibility >= 0.34 ? "Adequate field coverage" : "Partial field",
          },
          {
            name: "exposure",
            label: "Over/underexposure",
            passed: overPct <= 0.12 && underPct <= 0.35,
            value: `Hi ${Math.round(overPct * 100)}% · Lo ${Math.round(underPct * 100)}%`,
            detail:
              overPct <= 0.12 && underPct <= 0.35
                ? "Within dynamic range"
                : "Clipping detected",
          },
          {
            name: "resolution",
            label: "Image resolution",
            passed: Math.min(natW, natH) >= 256,
            value: `${natW} × ${natH} px`,
            detail:
              Math.min(natW, natH) >= 256
                ? "Sufficient spatial detail"
                : "Low resolution",
          },
          {
            name: "artifacts",
            label: "Obstructions & artifacts",
            passed: glarePct <= 0.06,
            value: `${Math.round(glarePct * 100)}% neutral glare`,
            detail: glarePct <= 0.06 ? "Minimal surface glare" : "Glare/haze present",
          },
        ],
        enhanced_available: Boolean(enhancedUrl),
        enhanced_url: enhancedUrl ?? null,
      },
    };
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

export async function uploadAndCheckQuality(params: {
  file: File;
  eyeSide: "right" | "left";
  patientName?: string;
  analysisId?: string;
  accessToken?: string;
  onStage?: (stage: string) => void;
}): Promise<{
  analysisId: string;
  accessToken: string;
  backendConnected: boolean;
  originalUrl: string;
  quality: QualityAssessment;
}> {
  params.onStage?.("Validating retinal image...");
  const fd = new FormData();
  fd.append("file", params.file);
  fd.append("eye_side", params.eyeSide);
  fd.append("consent", "true");
  if (params.patientName) fd.append("patient_name", params.patientName);
  if (params.analysisId) fd.append("analysis_id", params.analysisId);

  try {
    const res = await fetch("/api/retina/upload", {
      method: "POST",
      body: fd,
      headers: authHeaders(params.accessToken),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json.offline) throw new Error("OFFLINE");
    saveStoredSessionRefs(json.analysis_id, json.access_token);
    return {
      analysisId: json.analysis_id,
      accessToken: json.access_token,
      backendConnected: true,
      originalUrl: json.original_url,
      quality: json.quality,
    };
  } catch {
    const fallbackId = params.analysisId || "LOCAL-PREVIEW";
    const local = await evaluateLocalImageQuality(
      params.file,
      params.eyeSide,
      fallbackId,
      false,
    );
    return {
      analysisId: fallbackId,
      accessToken: params.accessToken || "",
      backendConnected: false,
      originalUrl: "",
      quality: local.quality,
    };
  }
}

export async function enhanceAndReassess(params: {
  file: File;
  eyeSide: "right" | "left";
  analysisId: string;
  accessToken?: string;
  backendConnected: boolean;
  onStage?: (stage: string) => void;
}): Promise<{
  enhancedUrl: string;
  quality: QualityAssessment;
  backendConnected: boolean;
}> {
  params.onStage?.("Enhancing image quality...");
  if (params.backendConnected && params.accessToken) {
    try {
      const res = await fetch("/api/retina/enhance", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders(params.accessToken),
        },
        body: JSON.stringify({
          analysis_id: params.analysisId,
          eye_side: params.eyeSide,
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.offline) throw new Error("OFFLINE");
      return {
        enhancedUrl: json.enhanced_url,
        quality: json.reassessed_quality,
        backendConnected: true,
      };
    } catch {
      // Fallback below
    }
  }
  const local = await evaluateLocalImageQuality(
    params.file,
    params.eyeSide,
    params.analysisId,
    true,
  );
  return {
    enhancedUrl: local.enhancedUrl || "",
    quality: local.quality,
    backendConnected: false,
  };
}

export async function runFullBackendPipeline(params: {
  analysisId: string;
  accessToken: string;
  eyeSide: "right" | "left";
  onStage?: (stage: string) => void;
}): Promise<EyePipelineBundle | null> {
  if (!params.accessToken || params.analysisId.startsWith("LOCAL")) {
    return null;
  }
  const hdrs = {
    "Content-Type": "application/json",
    ...authHeaders(params.accessToken),
  };
  const body = JSON.stringify({
    analysis_id: params.analysisId,
    eye_side: params.eyeSide,
  });

  try {
    params.onStage?.("Identifying retinal structures...");
    await fetch("/api/retina/enhance", {
      method: "POST",
      headers: hdrs,
      body,
      signal: AbortSignal.timeout(12000),
    });

    params.onStage?.("Detecting potential lesions...");
    await fetch("/api/retina/segment", {
      method: "POST",
      headers: hdrs,
      body,
      signal: AbortSignal.timeout(12000),
    });

    params.onStage?.("Running disease classification...");
    await fetch("/api/retina/classify", {
      method: "POST",
      headers: hdrs,
      body,
      signal: AbortSignal.timeout(12000),
    });

    params.onStage?.("Generating explainability maps...");
    await fetch("/api/retina/explain", {
      method: "POST",
      headers: hdrs,
      body,
      signal: AbortSignal.timeout(12000),
    });

    params.onStage?.("Preparing AI Studio visualization...");
    const bundleRes = await fetch(
      `/api/retina/analysis/${params.analysisId}`,
      {
        headers: authHeaders(params.accessToken),
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!bundleRes.ok) return null;
    const bundle = await bundleRes.json();
    if (bundle.offline) return null;
    return bundle.eyes?.[params.eyeSide] || null;
  } catch {
    return null;
  }
}

export async function fetchAnalysisBundle(
  analysisId: string,
  accessToken: string,
): Promise<{
  eyes: Partial<Record<"right" | "left", EyePipelineBundle>>;
  telemedicine?: TelemedicineBundle | null;
  capabilities?: Record<string, unknown>;
} | null> {
  if (!analysisId || !accessToken || analysisId.startsWith("LOCAL")) {
    return null;
  }
  try {
    const res = await fetch(`/api/retina/analysis/${analysisId}`, {
      headers: authHeaders(accessToken),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (json.offline) return null;
    return json;
  } catch {
    return null;
  }
}

export async function createTelemedicineReferral(params: {
  analysisId: string;
  accessToken: string;
  facility: string;
  notes?: string;
}): Promise<TelemedicineBundle | null> {
  if (!params.analysisId || !params.accessToken) return null;
  try {
    const res = await fetch("/api/telemedicine/referral", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders(params.accessToken),
      },
      body: JSON.stringify({
        analysis_id: params.analysisId,
        facility: params.facility,
        notes: params.notes,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (json.offline) return null;
    return json;
  } catch {
    return null;
  }
}

export async function submitSpecialistReview(params: {
  analysisId: string;
  accessToken: string;
  reviewerName: string;
  notes: string;
}): Promise<TelemedicineBundle | null> {
  if (!params.analysisId || !params.accessToken) return null;
  try {
    const res = await fetch(`/api/telemedicine/review/${params.analysisId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders(params.accessToken),
      },
      body: JSON.stringify({
        reviewer_name: params.reviewerName,
        notes: params.notes,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (json.offline) return null;
    return json;
  } catch {
    return null;
  }
}
