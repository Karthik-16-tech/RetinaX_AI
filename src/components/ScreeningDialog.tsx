import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  UserRound,
  Eye,
  Camera,
  ArrowLeft,
  ArrowRight,
  LockKeyhole,
  X,
  ImagePlus,
  Check,
} from "lucide-react";
import ParticleEye from "./ParticleEye";
import { Brand } from "./Navbar";
import QualityAssessmentModal from "./QualityAssessmentModal";
import {
  enhanceAndReassess,
  uploadAndCheckQuality,
  type BackendSessionState,
  type QualityAssessment,
} from "../api/retinaApi";
import "./screening-dialog.css";

const steps = ["Patient details", "Eye health", "Fundus images"];
const icons = [UserRound, Eye, Camera];
const uploadEnabled = import.meta.env.VITE_SCREENING_UPLOAD === "true";
function Choice({
  label,
  name,
  options,
}: {
  label: string;
  name: string;
  options: string[];
}) {
  return (
    <label>
      {label}
      <select name={name} required defaultValue="">
        <option value="" disabled>
          Select an option
        </option>
        {options.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
    </label>
  );
}

function Photo({
  side,
  file,
  quality,
  change,
}: {
  side: string;
  file?: File;
  quality?: QualityAssessment;
  change: (f?: File) => void;
}) {
  const [preview, set] = useState("");
  const [error, report] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!file) {
      set("");
      return;
    }
    const url = URL.createObjectURL(file);
    set(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  function clear(message = "") {
    input.current!.value = "";
    change();
    report(message);
  }
  return (
    <div className="rx-photo">
      <strong>{side} eye</strong>
      <input
        hidden
        ref={input}
        type="file"
        accept="image/png,image/jpeg"
        aria-label={side + " eye image"}
        onChange={(e) => {
          const next = e.target.files?.[0];
          if (!next) return;
          if (
            !["image/jpeg", "image/png"].includes(next.type) ||
            !next.size ||
            next.size > 20 * 1024 * 1024
          ) {
            clear("Choose a JPG or PNG up to 20 MB.");
            return;
          }
          report("");
          change(next);
        }}
      />
      <button type="button" onClick={() => input.current?.click()}>
        {preview ? (
          <img
            alt={side + " eye preview"}
            src={preview}
            onError={() => clear("This image could not be opened.")}
          />
        ) : (
          <ImagePlus />
        )}
        {file ? "Replace image" : "Choose image"}
      </button>
      {file && quality && (
        <span className={`rx-qa-pill ${quality.status}`}>
          {quality.status === "clear"
            ? "Clear"
            : quality.status === "minor_issues"
              ? "Minor issues"
              : "Limited visibility"}
          {quality.quality_score != null
            ? ` · ${Math.round(quality.quality_score * 100)}%`
            : ""}
        </span>
      )}
      {file && (
        <button type="button" onClick={() => clear()}>
          Remove
        </button>
      )}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}

export type Intake = {
  data: FormData;
  id?: string;
  date: Date;
  backendState?: BackendSessionState;
};
export type OnComplete = (screening: Intake) => void;
export default function ScreeningDialog({
  close,
  complete,
  initial,
}: {
  close: () => void;
  complete: OnComplete;
  initial?: Intake;
}) {
  const value = (key: string) => initial?.data.get(key);
  const file = (key: string) => {
    const f = value(key);
    return f instanceof File ? f : undefined;
  };
  const dialog = useRef<HTMLDialogElement>(null),
    heading = useRef<HTMLHeadingElement>(null);
  const [step, go] = useState(initial ? 2 : 0),
    [diabetes, setType] = useState(String(value("diabetes") || ""));
  const [right, setRight] = useState<File | undefined>(file("right")),
    [left, setLeft] = useState<File | undefined>(file("left"));
  const [busy, pending] = useState(false),
    [error, report] = useState("");
  const [qaOpen, setQaOpen] = useState(false);
  const [qaSide, setQaSide] = useState<"right" | "left">("right");
  const [qaBusy, setQaBusy] = useState(false);
  const [qaStage, setQaStage] = useState("");
  const [qaPreviewUrl, setQaPreviewUrl] = useState("");
  const [enhancedPreviews, setEnhancedPreviews] = useState<{
    right?: string;
    left?: string;
  }>({});
  const [backendState, setBackendState] = useState<BackendSessionState>(
    () =>
      initial?.backendState || {
        backendConnected: false,
        stageLabel: "",
        processing: false,
        eyes: {},
      },
  );
  const uploadTokenRef = useRef(0);
  const createdUrlsRef = useRef<string[]>([]);

  async function inspectUploadedEye(eyeSide: "right" | "left", nextFile?: File) {
    if (!nextFile) {
      if (qaSide === eyeSide) setQaOpen(false);
      return;
    }
    const token = ++uploadTokenRef.current;
    const objUrl = URL.createObjectURL(nextFile);
    createdUrlsRef.current.push(objUrl);
    setQaSide(eyeSide);
    setQaPreviewUrl(objUrl);
    setEnhancedPreviews((prev) => ({ ...prev, [eyeSide]: undefined }));
    setQaOpen(true);
    setQaBusy(true);
    setQaStage("Validating retinal image...");

    const formEl = dialog.current?.querySelector("form");
    const patientInput = formEl?.querySelector<HTMLInputElement>("[name=name]");
    const patientName =
      patientInput?.value?.trim() || String(value("name") || "");

    const res = await uploadAndCheckQuality({
      file: nextFile,
      eyeSide,
      patientName,
      analysisId: backendState.analysisId,
      accessToken: backendState.accessToken,
      onStage: setQaStage,
    });
    if (token !== uploadTokenRef.current) {
      return;
    }
    setBackendState((prev) => ({
      ...prev,
      analysisId: res.analysisId,
      accessToken: res.accessToken,
      backendConnected: res.backendConnected,
      eyes: {
        ...prev.eyes,
        [eyeSide]: {
          eye_side: eyeSide,
          original_url: res.originalUrl || "",
          quality: res.quality,
        },
      },
    }));
    setQaBusy(false);
  }

  async function handleEnhanceActive() {
    const fileObj = qaSide === "right" ? right : left;
    if (!fileObj || qaBusy) return;
    setQaBusy(true);
    const res = await enhanceAndReassess({
      file: fileObj,
      eyeSide: qaSide,
      analysisId: backendState.analysisId || "LOCAL-PREVIEW",
      accessToken: backendState.accessToken,
      backendConnected: backendState.backendConnected,
      onStage: setQaStage,
    });
    setEnhancedPreviews((prev) => ({ ...prev, [qaSide]: res.enhancedUrl }));
    setBackendState((prev) => ({
      ...prev,
      backendConnected: res.backendConnected || prev.backendConnected,
      eyes: {
        ...prev.eyes,
        [qaSide]: {
          ...(prev.eyes[qaSide] || {
            eye_side: qaSide,
            original_url: "",
          }),
          enhanced_url: res.enhancedUrl,
          quality: res.quality,
        },
      },
    }));
    setQaBusy(false);
  }

  useEffect(() => {
    return () => {
      createdUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      createdUrlsRef.current = [];
    };
  }, []);
  useEffect(() => {
    const el = dialog.current!;
    if (initial) {
      for (const field of el.querySelectorAll("input,select")) {
        if (!(
          field instanceof HTMLInputElement ||
          field instanceof HTMLSelectElement
        ))
          continue;
        const answer = value(field.name);
        if (typeof answer !== "string" || field.name === "consent") continue;
        if (field instanceof HTMLInputElement && field.type === "radio")
          field.checked = field.value === answer;
        else field.value = answer;
      }
    }
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    heading.current?.focus();
    heading.current?.closest("form")?.scrollTo(0, 0);
  }, [step]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (step < 2) {
      go(step + 1);
      return;
    }
    if (!right && !left) {
      report("Choose at least one fundus image.");
      return;
    }
    const data = new FormData(e.currentTarget);
    if (right) data.set("right", right);
    if (left) data.set("left", left);
    const date = new Date();
    if (!uploadEnabled) {
      complete({ data, date, backendState });
      return;
    }
    pending(true);
    report("");
    try {
      const res = await fetch("/api/screenings", {
        method: "POST",
        body: data,
        redirect: "error",
        signal: AbortSignal.timeout(60000),
      });
      if (!res.ok) throw Error();
      const { id } = await res.json();
      if (typeof id !== "string" || !/^[a-zA-Z0-9_-]+$/.test(id)) throw Error();
      complete({ data, id, date });
    } catch {
      pending(false);
      report(
        "Upload could not be confirmed. Check the screening service before retrying.",
      );
    }
  }
  return (
    <dialog
      ref={dialog}
      className="rx-dialog"
      aria-labelledby="rx-heading"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <section className="rx-intro">
        <Brand />
        <div className="rx-art">
          <ParticleEye />
        </div>
        <div className="rx-copy">
          <h2>
            Let’s understand
            <br />
            your eye health.
          </h2>
          <p>A few details before your retinal screening.</p>
        </div>
        <ol>
          {steps.map((s, i) => {
            const Icon = i < step ? Check : icons[i];
            return (
              <li key={s} aria-current={i === step ? "step" : undefined}>
                <span>
                  <Icon />
                </span>
                {s}
              </li>
            );
          })}
        </ol>
      </section>
      <form autoComplete="off" onSubmit={submit}>
        <button
          className="rx-close"
          type="button"
          aria-label="Close screening"
          disabled={busy}
          onClick={close}
        >
          <X />
        </button>
        <div className="rx-progress">
          Step {step + 1} of 3
          <div>
            <span style={{ width: ((step + 1) * 100) / 3 + "%" }} />
          </div>
        </div>
        <h2 id="rx-heading" tabIndex={-1}>
          {["Your details", "Your eye health", "Your fundus images"][step]}
        </h2>
        <p>
          {
            [
              "Tell us who this screening is for.",
              "Tell us about your medical and eye history.",
              "Choose one or both retinal photographs taken with a fundus camera.",
            ][step]
          }
        </p>
        <fieldset hidden={step !== 0}>
          <label>
            Full name
            <input
              name="name"
              placeholder="Enter your full name"
              required
              pattern=".*\S.*"
              maxLength={120}
            />
          </label>
          <div className="rx-pair">
            <label>
              Age
              <input
                type="number"
                name="age"
                required
                min="0"
                max="130"
                placeholder="Enter age"
              />
            </label>
            <Choice
              name="language"
              label="Preferred language"
              options={["English", "తెలుగు", "हिन्दी"]}
            />
          </div>
        </fieldset>
        <fieldset hidden={step !== 1} disabled={step === 0}>
          <div className="rx-pair">
            <label>
              Diabetes type
              <select
                name="diabetes"
                required
                value={diabetes}
                onChange={(e) => setType(e.target.value)}
              >
                <option disabled value="">
                  Select an option
                </option>
                {[
                  "Type 1",
                  "Type 2",
                  "Gestational",
                  "Other",
                  "No diabetes",
                  "Unsure",
                ].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            {diabetes !== "No diabetes" && (
              <Choice
                name="duration"
                label="Years since diagnosis"
                options={[
                  "Less than 1 year",
                  "1–5 years",
                  "6–10 years",
                  "More than 10 years",
                  "Unsure",
                ]}
              />
            )}
          </div>
          <fieldset>
            <legend>Have you noticed any changes in your vision?</legend>
            <div className="rx-radios">
              {["No", "Yes", "Unsure"].map((x) => (
                <label key={x}>
                  <input type="radio" required name="vision" value={x} />
                  {x}
                </label>
              ))}
            </div>
          </fieldset>
          <Choice
            name="previous"
            label="Previous retinal screening"
            options={[
              "Never",
              "Within the last year",
              "1–2 years ago",
              "More than 2 years ago",
              "Unsure",
            ]}
          />
          <label>
            Other eye conditions or treatments <span>(optional)</span>
            <input
              name="conditions"
              maxLength={500}
              placeholder="e.g. surgery, injections, laser treatment"
            />
          </label>
        </fieldset>
        <fieldset hidden={step !== 2} disabled={busy || step !== 2}>
          <div className="rx-pair">
            <Photo
              side="Right"
              file={right}
              quality={backendState.eyes.right?.quality || undefined}
              change={(f) => {
                setRight(f);
                report("");
                inspectUploadedEye("right", f);
              }}
            />
            <Photo
              side="Left"
              file={left}
              quality={backendState.eyes.left?.quality || undefined}
              change={(f) => {
                setLeft(f);
                report("");
                inspectUploadedEye("left", f);
              }}
            />
          </div>
          {uploadEnabled ? (
            <label className="rx-consent">
              <input required name="consent" type="checkbox" />I consent to
              sending these details and images for retinal screening.
            </label>
          ) : (
            <p>JPG or PNG · Up to 20 MB per image</p>
          )}
          {error && <span role="alert">{error}</span>}
        </fieldset>
        <div className="rx-end">
          <div className="rx-note">
            <LockKeyhole />
            {uploadEnabled
              ? "Your details and images will be sent only when you submit the screening."
              : "Preview mode. Your details and images stay in this tab. Refresh or end the session to clear them."}
          </div>
          <div className="rx-actions">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (!step) close();
                else {
                  go(step - 1);
                  report("");
                }
              }}
            >
              <ArrowLeft />
              {step ? "Back" : "Cancel"}
            </button>
            <button type="submit" disabled={busy}>
              {step < 2
                ? "Continue"
                : busy
                  ? "Uploading…"
                  : uploadEnabled
                    ? "Submit screening"
                    : "Continue"}
              <ArrowRight />
            </button>
          </div>
        </div>
      </form>
      <QualityAssessmentModal
        open={qaOpen}
        eyeSide={qaSide}
        previewUrl={qaPreviewUrl}
        quality={backendState.eyes[qaSide]?.quality || undefined}
        enhancedPreviewUrl={enhancedPreviews[qaSide]}
        stageLabel={qaStage}
        busy={qaBusy}
        onEnhance={handleEnhanceActive}
        onContinue={() => setQaOpen(false)}
        onClose={() => setQaOpen(false)}
      />
    </dialog>
  );
}
