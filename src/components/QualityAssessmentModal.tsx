import { useEffect, useState } from "react";
import {
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  ShieldAlert,
  X,
  ArrowRight,
  LoaderCircle,
} from "lucide-react";
import type { QualityAssessment } from "../api/retinaApi";
import "./quality-assessment.css";

type Props = {
  open: boolean;
  eyeSide: "right" | "left";
  previewUrl: string;
  quality?: QualityAssessment;
  enhancedPreviewUrl?: string;
  stageLabel: string;
  busy: boolean;
  onEnhance: () => void;
  onContinue: () => void;
  onClose: () => void;
};

export default function QualityAssessmentModal({
  open,
  eyeSide,
  previewUrl,
  quality,
  enhancedPreviewUrl,
  stageLabel,
  busy,
  onEnhance,
  onContinue,
  onClose,
}: Props) {
  const [showEnhanced, setShowEnhanced] = useState(false);

  useEffect(() => {
    setShowEnhanced(Boolean(enhancedPreviewUrl));
  }, [enhancedPreviewUrl, previewUrl]);

  if (!open) return null;

  const status = quality?.status || "minor_issues";
  const hasEnhanced = Boolean(enhancedPreviewUrl || quality?.enhanced_url);
  const shownSrc =
    showEnhanced && (enhancedPreviewUrl || quality?.enhanced_url)
      ? (enhancedPreviewUrl || quality?.enhanced_url)!
      : previewUrl;

  return (
    <section
      className="rx-rqa-dialog"
      role="dialog"
      aria-labelledby="rqa-heading"
    >
      <div className="rx-rqa-head">
        <div>
          <span className="rx-rqa-eyebrow">
            {eyeSide === "right" ? "Right eye (OD)" : "Left eye (OS)"} · Real-time QA
          </span>
          <h3 id="rqa-heading">Retinal Image Quality Assessment</h3>
        </div>
        <button
          type="button"
          className="rx-rqa-close"
          aria-label="Close quality assessment"
          onClick={onClose}
        >
          <X />
        </button>
      </div>

      <div className="rx-rqa-preview-row">
        <div className="rx-rqa-thumb">
          <img
            src={shownSrc}
            alt={showEnhanced ? "Enhanced fundus preview" : "Uploaded fundus preview"}
          />
          {hasEnhanced && (
            <div className="rx-rqa-compare-tabs" role="group" aria-label="Compare image enhancement">
              <button
                type="button"
                aria-pressed={!showEnhanced}
                onClick={() => setShowEnhanced(false)}
              >
                Original
              </button>
              <button
                type="button"
                aria-pressed={showEnhanced}
                onClick={() => setShowEnhanced(true)}
              >
                CLAHE Enhanced
              </button>
            </div>
          )}
        </div>

        <div className="rx-rqa-status-col">
          {busy ? (
            <div className="rx-rqa-banner loading" role="status">
              <LoaderCircle className="spin" />
              <div>
                <strong>{stageLabel || "Validating retinal image..."}</strong>
                <p>Evaluating optical sharpness, contrast & fundus field coverage.</p>
              </div>
            </div>
          ) : quality ? (
            <div className={`rx-rqa-banner ${status}`} role="status">
              {status === "clear" ? (
                <CheckCircle2 />
              ) : status === "minor_issues" ? (
                <AlertTriangle />
              ) : (
                <ShieldAlert />
              )}
              <div>
                <strong>{quality.headline}</strong>
                <p>{quality.message}</p>
              </div>
            </div>
          ) : null}

          {quality?.quality_score != null && (
            <div className="rx-rqa-score">
              <span>Quality score ({quality.engine === "browser_canvas_offline" ? "Local QA" : "Backend QA"})</span>
              <b>{Math.round(quality.quality_score * 100)}%</b>
            </div>
          )}
        </div>
      </div>

      {quality && (
        <>
          <ul className="rx-rqa-metrics" aria-label="Quality checks">
            {quality.metrics.map((m) => (
              <li key={m.name} className={m.passed ? "ok" : "warn"}>
                <span>{m.label}</span>
                <b>{m.value}</b>
              </li>
            ))}
          </ul>

          {quality.issues.length > 0 && (
            <div className="rx-rqa-issues">
              {quality.issues.map((issue) => (
                <p key={issue}>• {issue}</p>
              ))}
            </div>
          )}
        </>
      )}

      <div className="rx-rqa-actions">
        {quality?.status === "minor_issues" && !hasEnhanced && (
          <button
            type="button"
            className="rx-rqa-btn secondary"
            disabled={busy}
            onClick={onEnhance}
          >
            <Sparkles />
            Enhance &amp; Analyze
          </button>
        )}
        {quality?.status === "unclear" && !hasEnhanced && (
          <button
            type="button"
            className="rx-rqa-btn secondary"
            disabled={busy}
            onClick={onEnhance}
          >
            <Sparkles />
            Preview enhanced
          </button>
        )}
        <button
          type="button"
          className="rx-rqa-btn primary"
          disabled={busy}
          onClick={onContinue}
        >
          Continue Analysis
          <ArrowRight />
        </button>
      </div>
    </section>
  );
}
