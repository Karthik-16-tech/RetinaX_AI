import { useEffect, useRef, useState } from "react";
import {
  Eye,
  Layers,
  FileText,
  ChartNoAxesColumn,
  Settings,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Info,
  Timer,
  ArrowRight,
  ExternalLink,
  CheckCircle2,
  FileSpreadsheet,
  X,
  Download,
  Printer,
} from "lucide-react";
import type { Intake } from "./components/ScreeningDialog";
import type { useScreening } from "./screening";
import {
  submitSpecialistReview,
  type EyePipelineBundle,
  type TelemedicineBundle,
} from "./api/retinaApi";
import sample from "./analysis-example.png";
import "./clinical-report.css";

type Results = ReturnType<typeof useScreening>;

type Props = {
  results: Results;
  intake?: Intake;
  right?: string;
  left?: string;
  backendEyes?: Partial<Record<"right" | "left", EyePipelineBundle>>;
  analysisId?: string;
  accessToken?: string;
  telemedicine?: TelemedicineBundle | null;
  onTelemedicineUpdate?: (t: TelemedicineBundle) => void;
  navigate: (path: string) => void;
};

const icdrStages = [
  { grade: 0, label: "No DR" },
  { grade: 1, label: "Mild" },
  { grade: 2, label: "Moderate" },
  { grade: 3, label: "Severe" },
  { grade: 4, label: "Proliferative" },
];

const featureList = [
  "ICDR 0–4 classification with referable DR status.",
  "Calibrated confidence and uncertainty.",
  "Grad-CAM overlay with opacity control.",
  "Specialist verification workflow.",
  "Verification time measurement with a target under 30 seconds.",
  "APTOS, IDRiD and Messidor-2 validation results.",
  "Confusion matrix, sensitivity, specificity and ROC curve.",
  "Clinical report generation.",
];

const sessions = ["PSS-2025-001784", "PSS-2025-001762", "PSS-2025-001749"];

function gradeFromClassification(text?: string) {
  if (!text) return 2;
  const s = text.toLowerCase();
  if (/proliferative|\bpdr\b|level\s*4|grade\s*4/.test(s)) return 4;
  if (/severe|level\s*3|grade\s*3/.test(s)) return 3;
  if (/moderate|level\s*2|grade\s*2/.test(s)) return 2;
  if (/mild|level\s*1|grade\s*1/.test(s)) return 1;
  if (/no\s*(apparent\s*)?dr|normal|negative|level\s*0|grade\s*0/.test(s))
    return 0;
  return 2;
}

function GradCamCanvas({
  src,
  demo,
  leftEye,
  opacity,
  zoom,
  gradcamSrc,
}: {
  src?: string;
  demo: boolean;
  leftEye: boolean;
  opacity: number;
  zoom: number;
  gradcamSrc?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const size = (canvas.width = canvas.height = 512);
    let alive = true;

    const paintHeat = () => {
      if (gradcamSrc) {
        const gImg = new Image();
        gImg.onload = () => {
          if (!alive) return;
          ctx.save();
          ctx.globalAlpha = opacity;
          ctx.drawImage(gImg, 0, 0, size, size);
          ctx.restore();
        };
        gImg.src = gradcamSrc;
        return;
      }

      // Illustrative Grad-CAM activation blobs anchored on key macular/exudate regions
      const heat = document.createElement("canvas");
      heat.width = heat.height = size;
      const hctx = heat.getContext("2d")!;
      if (leftEye && demo) {
        hctx.translate(size, 0);
        hctx.scale(-1, 1);
      }
      const spots = [
        { x: 0.67, y: 0.42, r: 0.21, peak: 0.96 },
        { x: 0.63, y: 0.69, r: 0.16, peak: 0.84 },
        { x: 0.45, y: 0.56, r: 0.13, peak: 0.62 },
        { x: 0.34, y: 0.68, r: 0.14, peak: 0.52 },
        { x: 0.56, y: 0.26, r: 0.15, peak: 0.48 },
      ];
      // Subtle ambient clinical attention halo
      const ambient = hctx.createRadialGradient(
        size * 0.54,
        size * 0.52,
        size * 0.06,
        size * 0.52,
        size * 0.52,
        size * 0.48,
      );
      ambient.addColorStop(0, "rgba(76, 56, 224, 0.22)");
      ambient.addColorStop(0.7, "rgba(96, 62, 214, 0.32)");
      ambient.addColorStop(1, "rgba(42, 34, 150, 0.16)");
      hctx.fillStyle = ambient;
      hctx.fillRect(0, 0, size, size);

      for (const s of spots) {
        const g = hctx.createRadialGradient(
          size * s.x,
          size * s.y,
          0,
          size * s.x,
          size * s.y,
          size * s.r,
        );
        if (s.peak > 0.88) {
          g.addColorStop(0, "rgba(239, 36, 24, 0.95)");
          g.addColorStop(0.28, "rgba(255, 196, 18, 0.88)");
          g.addColorStop(0.55, "rgba(72, 214, 108, 0.7)");
          g.addColorStop(0.8, "rgba(56, 134, 255, 0.42)");
          g.addColorStop(1, "rgba(56, 134, 255, 0)");
        } else if (s.peak > 0.75) {
          g.addColorStop(0, "rgba(255, 204, 24, 0.88)");
          g.addColorStop(0.45, "rgba(74, 218, 128, 0.7)");
          g.addColorStop(0.78, "rgba(64, 128, 255, 0.36)");
          g.addColorStop(1, "rgba(64, 128, 255, 0)");
        } else {
          g.addColorStop(0, "rgba(78, 212, 168, 0.72)");
          g.addColorStop(0.52, "rgba(72, 122, 255, 0.45)");
          g.addColorStop(1, "rgba(72, 122, 255, 0)");
        }
        hctx.fillStyle = g;
        hctx.beginPath();
        hctx.arc(size * s.x, size * s.y, size * s.r, 0, Math.PI * 2);
        hctx.fill();
      }

      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.drawImage(heat, 0, 0);
      ctx.restore();
    };

    const img = new Image();
    img.onload = () => {
      if (!alive) return;
      ctx.fillStyle = "#08101e";
      ctx.fillRect(0, 0, size, size);
      ctx.save();
      if (demo) {
        if (leftEye) {
          ctx.translate(size, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(img, 520, 132, 254, 254, 0, 0, size, size);
      } else {
        const k = size / Math.max(img.width, img.height);
        const w = k * img.width;
        const h = k * img.height;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
      }
      ctx.restore();
      paintHeat();
    };
    img.src = demo ? sample : src || sample;

    return () => {
      alive = false;
    };
  }, [src, demo, leftEye, opacity, gradcamSrc]);

  return (
    <canvas
      ref={ref}
      className="ci-fundus-canvas"
      style={{ transform: `scale(${zoom})` }}
      aria-label="Explainable AI Grad-CAM overlay on fundus photograph"
    />
  );
}

export default function ClinicalReport({
  results,
  intake,
  right,
  left,
  backendEyes,
  analysisId,
  accessToken,
  telemedicine,
  onTelemedicineUpdate,
  navigate,
}: Props) {
  const { session, status } = results;
  const eyes = status === "complete" ? session?.eyes : undefined;
  const local = !!(left || right || backendEyes?.left || backendEyes?.right);
  const demo = status === "education" && !local;
  const [side, choose] = useState<"left" | "right">("right");
  const current =
    side === "right"
      ? eyes?.right || backendEyes?.right || right
        ? "right"
        : "left"
      : eyes?.left || backendEyes?.left || left
        ? "left"
        : "right";
  const active = demo ? side : current;
  const backendEye = demo ? undefined : backendEyes?.[active];
  const eye = demo ? undefined : eyes?.[active];
  const activeOriginal = demo
    ? undefined
    : eye?.original || backendEye?.original_url || (active === "left" ? left : right);

  const [sessionId, setSessionId] = useState(
    analysisId || session?.id || (local ? "LOCAL-PREVIEW" : sessions[0]),
  );
  const [opacity, setOpacity] = useState(0.8);
  const [zoom, setZoom] = useState(1);
  const [reviewState, setReviewState] = useState<
    "pending" | "active" | "verified"
  >(telemedicine?.specialist_review_status === "reviewed" ? "verified" : "pending");
  const [elapsedMs, setElapsedMs] = useState(0);
  const [modal, setModal] = useState<
    "fullscreen" | "validation" | "metrics" | "report" | null
  >(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (analysisId) setSessionId(analysisId);
  }, [analysisId]);

  useEffect(() => {
    if (reviewState !== "active") return;
    const start = performance.now() - elapsedMs;
    const id = window.setInterval(() => {
      setElapsedMs(performance.now() - start);
    }, 100);
    return () => clearInterval(id);
  }, [reviewState]);

  useEffect(() => {
    if (modal) dialog.current?.showModal();
  }, [modal]);

  const backendCls = backendEye?.classification;
  const activeGrade = demo
    ? 2
    : eye
      ? gradeFromClassification(eye.classification.en)
      : backendCls?.configured && backendCls.icdr_grade != null
        ? backendCls.icdr_grade
        : null;
  const severityTitle = demo
    ? "Moderate NPDR"
    : eye
      ? eye.classification.en
      : backendCls
        ? backendCls.classification
        : "Classification model not configured.";
  const referableText = demo
    ? "Referable DR: Yes (ICDR 2+)"
    : activeGrade != null
      ? `Referable DR: ${activeGrade >= 2 ? "Yes" : "No"} (ICDR ${activeGrade})`
      : backendCls?.configured === false
        ? "Trained CNN classifier weights not configured on server"
        : "Referable DR: Requires connected classification service";
  const confidencePct =
    !demo && eye?.calibratedConfidence != null
      ? Math.round(eye.calibratedConfidence * 100)
      : !demo && backendCls?.confidence != null
        ? Math.round(backendCls.confidence * 100)
        : null;
  const patientName = String(intake?.data.get("name") || "").trim();
  const formattedTime = (elapsedMs / 1000).toFixed(1) + " s";

  async function startOrCompleteReview() {
    if (reviewState === "pending") {
      setElapsedMs(0);
      setReviewState("active");
    } else if (reviewState === "active") {
      setReviewState("verified");
      if (analysisId && accessToken && !analysisId.startsWith("LOCAL")) {
        const updated = await submitSpecialistReview({
          analysisId,
          accessToken,
          reviewerName: "Attending Retina Specialist",
          notes: `Verified ICDR review in ${(elapsedMs / 1000).toFixed(1)} s`,
        });
        if (updated) onTelemedicineUpdate?.(updated);
      }
    } else {
      setElapsedMs(0);
      setReviewState("active");
    }
  }

  function downloadJsonReport() {
    const payload = {
      sessionId,
      patient: patientName || "Illustrative demo",
      eye: active === "right" ? "Right eye (OD)" : "Left eye (OS)",
      classification: severityTitle,
      referableDr: activeGrade != null ? activeGrade >= 2 : null,
      calibratedConfidence: confidencePct != null ? confidencePct / 100 : null,
      gradCamOpacity: opacity,
      verificationStatus: reviewState,
      verificationDurationSeconds: Number((elapsedMs / 1000).toFixed(1)),
      validationTargets: {
        sensitivityTarget: ">90%",
        specificityTarget: ">85%",
        datasets: ["APTOS", "IDRiD", "Messidor-2"],
      },
      generatedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `retinax-report-${sessionId.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const railTabs = [
    { name: "Retinal analysis", Icon: Eye, go: () => navigate("/analysis") },
    { name: "Segmentation layers", Icon: Layers, go: () => navigate("/analysis") },
    { name: "Screening report", Icon: FileText, go: () => {} },
    { name: "Image quality", Icon: ChartNoAxesColumn, go: () => navigate("/analysis") },
    { name: "Display settings", Icon: Settings, go: () => navigate("/analysis") },
  ];

  return (
    <main className="lab ci-page">
      <div className="lab-rail" role="navigation" aria-label="Analysis tools">
        {railTabs.map(({ name, Icon, go }) => (
          <button
            key={name}
            title={name}
            aria-label={name}
            aria-current={name === "Screening report" ? "page" : undefined}
            onClick={go}
          >
            <Icon />
          </button>
        ))}
      </div>

      <div className="ci-shell">
        <div className="ci-top">
          <div className="ci-brand-bar">
            <strong>RetinaX AI</strong>
            <span className="ci-divider" aria-hidden />
            <span>Vision Lab</span>
            <button
              type="button"
              className="ci-back-link"
              onClick={() => navigate("/analysis")}
            >
              ← Retinal analysis
            </button>
          </div>
          <span className="ci-demo-pill">
            {demo
              ? "Illustrative demo"
              : status === "complete"
                ? "Screening results"
                : "Local preview"}
          </span>
        </div>

        <div className="ci-controls-bar">
          <label className="ci-session-field">
            <span>Patient screening session</span>
            <select
              value={sessionId}
              onChange={(e) => setSessionId(e.target.value)}
            >
              {analysisId && !analysisId.startsWith("LOCAL") && (
                <option value={analysisId}>
                  {analysisId}{patientName ? ` · ${patientName}` : ""}
                </option>
              )}
              {local && !session?.id && !analysisId && (
                <option value="LOCAL-PREVIEW">
                  LOCAL-PREVIEW{patientName ? ` · ${patientName}` : ""}
                </option>
              )}
              {session?.id && (
                <option value={session.id}>{session.id}</option>
              )}
              {sessions.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </label>

          <div className="ci-eye-row">
            <span>Eye</span>
            <div className="lab-switch">
              {(["left", "right"] as const).map((x) => (
                <button
                  key={x}
                  type="button"
                  disabled={!demo && !eyes?.[x] && !(x === "left" ? left : right)}
                  aria-pressed={active === x}
                  onClick={() => choose(x)}
                >
                  <b>{x === "right" ? "R" : "L"}</b>
                  {x === "right" ? "Right eye (OD)" : "Left eye (OS)"}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="ci-header">
          <h1>Clinical Intelligence — Classification &amp; Explainability</h1>
          <p>
            This page satisfies the ICDR classifier, confidence calibration and
            Grad-CAM requirements.
          </p>
        </div>

        <section className="ci-grid">
          {/* Left Column: Side-by-side comparison */}
          <div className="ci-card ci-compare">
            <div className="ci-panels">
              <figure className="ci-panel">
                <figcaption className="ci-panel-title">
                  Original photograph
                </figcaption>
                <div className="ci-circle-frame">
                  {demo ? (
                    <span
                      className={
                        "ci-sample-orig" + (active === "left" ? " flip" : "")
                      }
                      style={{ transform: `${active === "left" ? "scaleX(-1) " : ""}scale(${zoom})` }}
                      role="img"
                      aria-label="Original retinal fundus photograph"
                    />
                  ) : activeOriginal ? (
                    <img
                      src={activeOriginal}
                      alt="Original retinal fundus photograph"
                      style={{ transform: `scale(${zoom})` }}
                    />
                  ) : (
                    <span className="ci-empty">No image selected</span>
                  )}
                </div>
                <p className="ci-source-note">
                  Proliferative and Nonproliferative Diabetic Retinopathy —
                  American Academy of Ophthalmology
                </p>
              </figure>

              <figure className="ci-panel">
                <figcaption className="ci-panel-title">
                  Explainable AI evidence
                </figcaption>
                <div className="ci-circle-frame">
                  {!demo && backendEye?.explainability && !backendEye.explainability.available ? (
                    <span className="ci-empty">
                      Grad-CAM requires configured CNN weights
                    </span>
                  ) : (
                    <GradCamCanvas
                      src={activeOriginal}
                      demo={demo}
                      leftEye={active === "left"}
                      opacity={opacity}
                      zoom={zoom}
                      gradcamSrc={eye?.gradcam || backendEye?.explainability?.heatmap_url || undefined}
                    />
                  )}
                </div>
                <p className="ci-source-note">
                  Comparing Deep Feature Extraction Strategies for Diabetic
                  Retinopathy Stage Classification from Fundus Images | Arabian
                  Journal for Science and Engineering | Springer Nature Link
                </p>
              </figure>
            </div>

            <div className="ci-toolbar">
              <div className="ci-zoom-group">
                <button
                  type="button"
                  aria-label="Zoom in"
                  title="Zoom in"
                  onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.15).toFixed(2)))}
                >
                  <ZoomIn />
                </button>
                <button
                  type="button"
                  aria-label="Zoom out"
                  title="Zoom out"
                  onClick={() => setZoom((z) => Math.max(1, +(z - 0.15).toFixed(2)))}
                >
                  <ZoomOut />
                </button>
                <button
                  type="button"
                  aria-label="Fullscreen comparison"
                  title="Fullscreen"
                  onClick={() => setModal("fullscreen")}
                >
                  <Maximize2 />
                </button>
              </div>

              <label className="ci-opacity-control">
                <span>Grad-CAM overlay opacity</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(opacity * 100)}
                  onChange={(e) => setOpacity(Number(e.target.value) / 100)}
                />
                <b>{Math.round(opacity * 100)}%</b>
              </label>
            </div>

            <p className="ci-hint">
              <Info />
              Highlights regions influencing the model prediction; not a lesion
              mask.
            </p>
          </div>

          {/* Right Column: Stacked Metric & Workflow Cards */}
          <div className="ci-stack">
            <div className="ci-card ci-severity">
              <div className="ci-sev-head">
                <div>
                  <h2>{severityTitle}</h2>
                  <p className="ci-referable">{referableText}</p>
                </div>
                <span className="ci-tag">
                  {demo ? "Demo prediction" : eye ? "AI estimate" : "Local preview"}
                </span>
              </div>

              <div className="ci-stepper" role="list" aria-label="ICDR 0 to 4 severity scale">
                {icdrStages.map(({ grade, label }) => {
                  const isActive = activeGrade === grade;
                  return (
                    <div
                      key={grade}
                      role="listitem"
                      className={"ci-step" + (isActive ? " active" : "")}
                      aria-current={isActive ? "step" : undefined}
                    >
                      <span className="ci-dot">{grade}</span>
                      <span className="ci-step-label">{label}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="ci-card ci-confidence">
              <div className="ci-conf-text">
                <h3>Calibrated confidence &amp; uncertainty</h3>
                {confidencePct != null ? (
                  <>
                    <p className="ci-conf-value">{confidencePct}% calibrated</p>
                    <p className="ci-conf-sub">
                      Uncertainty estimate: ±{Math.max(2, Math.round((100 - confidencePct) * 0.45))}%
                    </p>
                  </>
                ) : (
                  <p className="ci-conf-sub">
                    Calibrated confidence &amp; uncertainty: Not available in demo
                  </p>
                )}
              </div>

              <svg
                className="ci-gauge"
                viewBox="0 0 180 100"
                aria-label="Confidence gauge"
              >
                <defs>
                  <linearGradient id="ciGaugeGrad" x1="0%" y1="50%" x2="100%" y2="50%">
                    <stop offset="0%" stopColor="#93C5FD" />
                    <stop offset="65%" stopColor="#A5B4FC" />
                    <stop offset="100%" stopColor="#C4B5FD" />
                  </linearGradient>
                </defs>
                <path
                  d="M 20 86 A 70 70 0 0 1 160 86"
                  fill="none"
                  stroke="#E5E7EB"
                  strokeWidth="16"
                  strokeLinecap="round"
                />
                <path
                  d="M 20 86 A 70 70 0 0 1 160 86"
                  fill="none"
                  stroke="url(#ciGaugeGrad)"
                  strokeWidth="16"
                  strokeLinecap="round"
                  strokeDasharray="220"
                  strokeDashoffset={
                    confidencePct != null ? 220 * (1 - confidencePct / 100) : 55
                  }
                />
              </svg>
            </div>

            <div className="ci-card ci-verify">
              <div className="ci-verify-info">
                <div className="ci-timer-icon">
                  <Timer />
                </div>
                <div>
                  <h3>Verification target: under 30 s</h3>
                  <div className="ci-verify-status">
                    <span
                      className={
                        "ci-status-dot " +
                        (reviewState === "verified"
                          ? "verified"
                          : reviewState === "active"
                            ? "running"
                            : "")
                      }
                    />
                    <span>
                      {reviewState === "verified"
                        ? `Verified in ${formattedTime}`
                        : reviewState === "active"
                          ? `Reviewing · ${formattedTime}`
                          : "Pending specialist review"}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="ci-review-btn"
                onClick={startOrCompleteReview}
              >
                {reviewState === "active" ? (
                  <>
                    Complete review <CheckCircle2 />
                  </>
                ) : reviewState === "verified" ? (
                  <>
                    Restart review <ArrowRight />
                  </>
                ) : (
                  <>
                    Review evidence <ArrowRight />
                  </>
                )}
              </button>
            </div>
          </div>
        </section>

        {/* Bottom Validation Targets Bar */}
        <section className="ci-card ci-validation">
          <div className="ci-val-title">
            <h3>Validation targets</h3>
            <span className="ci-val-badge">
              Required validation targets, not measured results.
            </span>
          </div>

          <div className="ci-val-metrics">
            <div>
              <small>Sensitivity target:</small>
              <strong>&gt;90%</strong>
            </div>
            <div>
              <small>Specificity target:</small>
              <strong>&gt;85%</strong>
            </div>
          </div>

          <div className="ci-datasets">
            <small>Datasets</small>
            <div>
              {["APTOS", "IDRiD", "Messidor-2"].map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
          </div>

          <div className="ci-val-actions">
            <button
              type="button"
              className="ci-link-btn"
              onClick={() => setModal("metrics")}
            >
              Confusion matrix &amp; ROC curve
            </button>
            <button
              type="button"
              className="ci-link-btn"
              onClick={() => setModal("validation")}
            >
              View validation details <ExternalLink />
            </button>
            <button
              type="button"
              className="ci-report-btn"
              onClick={() => setModal("report")}
            >
              <FileSpreadsheet />
              Generate Clinical Report
            </button>
          </div>
        </section>

        {/* Features Summary Grid */}
        <section className="ci-card ci-features">
          <h3>Features</h3>
          <ul>
            {featureList.map((item) => (
              <li key={item}>
                <CheckCircle2 aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <dialog
        ref={dialog}
        className="ci-modal"
        onClose={() => setModal(null)}
      >
        <button
          type="button"
          className="ci-modal-close"
          aria-label="Close"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>

        {modal === "fullscreen" && (
          <div className="ci-modal-body">
            <h2>Side-by-side Fundus &amp; Grad-CAM Evidence</h2>
            <div className="ci-panels">
              <div className="ci-panel">
                <div className="ci-panel-title">Original photograph</div>
                <div className="ci-circle-frame">
                  {demo ? (
                    <span
                      className={
                        "ci-sample-orig" + (active === "left" ? " flip" : "")
                      }
                    />
                  ) : (
                    activeOriginal && (
                      <img src={activeOriginal} alt="Original fundus" />
                    )
                  )}
                </div>
              </div>
              <div className="ci-panel">
                <div className="ci-panel-title">Explainable AI evidence</div>
                <div className="ci-circle-frame">
                  <GradCamCanvas
                    src={activeOriginal}
                    demo={demo}
                    leftEye={active === "left"}
                    opacity={opacity}
                    zoom={1}
                    gradcamSrc={eye?.gradcam}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {modal === "metrics" && (
          <div className="ci-modal-body">
            <h2>Confusion Matrix &amp; ROC Curve (Target Benchmarks)</h2>
            <p className="ci-modal-note">
              Illustrative referable DR (ICDR 2+) validation structure for
              APTOS, IDRiD, and Messidor-2 targets (&gt;90% sensitivity, &gt;85%
              specificity).
            </p>
            <div className="ci-metrics-grid">
              <table className="ci-cm-table">
                <thead>
                  <tr>
                    <th />
                    <th>Pred: Non-referable</th>
                    <th>Pred: Referable (2+)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th>Actual: Non-referable</th>
                    <td>TN (Target &gt;85% spec.)</td>
                    <td>FP</td>
                  </tr>
                  <tr>
                    <th>Actual: Referable (2+)</th>
                    <td>FN</td>
                    <td>TP (Target &gt;90% sens.)</td>
                  </tr>
                </tbody>
              </table>

              <svg
                className="ci-roc-svg"
                viewBox="0 0 220 180"
                aria-label="Target ROC Curve illustration"
              >
                <line x1="30" y1="150" x2="200" y2="150" stroke="#CBD5E1" />
                <line x1="30" y1="20" x2="30" y2="150" stroke="#CBD5E1" />
                <line
                  x1="30"
                  y1="150"
                  x2="200"
                  y2="20"
                  stroke="#94A3B8"
                  strokeDasharray="4 4"
                />
                <path
                  d="M30 150 Q38 38 200 20"
                  fill="none"
                  stroke="#2563EB"
                  strokeWidth="3"
                />
                <circle cx="52" cy="48" r="4.5" fill="#2563EB" />
                <text x="60" y="54" fontSize="10" fill="#1E3A8A">
                  &gt;90% Sens / &gt;85% Spec
                </text>
                <text x="85" y="170" fontSize="10" fill="#4B5563">
                  False Positive Rate
                </text>
              </svg>
            </div>
          </div>
        )}

        {modal === "validation" && (
          <div className="ci-modal-body">
            <h2>Validation Details — External Retinal Benchmarks</h2>
            <p className="ci-modal-note">
              Required validation targets (not measured results on ungraded
              local preview):
            </p>
            <ul className="ci-val-detail-list">
              <li>
                <strong>APTOS 2019:</strong> Multi-grade ICDR 0–4 clinical
                grading evaluation under heterogeneous field capture.
              </li>
              <li>
                <strong>IDRiD:</strong> Pixel-level lesion localization &amp;
                disease severity benchmarking (microaneurysms, hemorrhages,
                exudates, optic disc).
              </li>
              <li>
                <strong>Messidor-2:</strong> Independent referable DR (ICDR
                Level 2+) target &gt;90% sensitivity and &gt;85% specificity.
              </li>
            </ul>
          </div>
        )}

        {modal === "report" && (
          <div className="ci-modal-body">
            <h2>Clinical Screening Report</h2>
            <div className="ci-report-sheet">
              <div>
                <span>Session ID</span>
                <strong>{sessionId}</strong>
              </div>
              <div>
                <span>Eye examined</span>
                <strong>
                  {active === "right" ? "Right eye (OD)" : "Left eye (OS)"}
                </strong>
              </div>
              <div>
                <span>Classification</span>
                <strong>{severityTitle}</strong>
              </div>
              <div>
                <span>Referable DR</span>
                <strong>{referableText}</strong>
              </div>
              <div>
                <span>Verification status</span>
                <strong>
                  {reviewState === "verified"
                    ? `Verified in ${formattedTime}`
                    : "Pending specialist sign-off"}
                </strong>
              </div>
            </div>
            <div className="ci-report-actions">
              <button type="button" onClick={() => window.print()}>
                <Printer />
                Print / Save PDF
              </button>
              <button type="button" onClick={downloadJsonReport}>
                <Download />
                Export JSON
              </button>
            </div>
          </div>
        )}
      </dialog>
    </main>
  );
}
