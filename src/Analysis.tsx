import RetinaModel from "./RetinaModel";
import "./retina-model.css";
import { useState, useRef } from "react";
import {
  Eye,
  Layers,
  FileText,
  ChartNoAxesColumn,
  Settings,
  ChevronRight,
  X,
  ScanEye,
  Box,
  LayoutGrid,
  Network,
} from "lucide-react";
import type { useScreening } from "./screening";
import type { EyePipelineBundle } from "./api/retinaApi";
import "./analysis.css";

type Results = ReturnType<typeof useScreening>;
type Scan = NonNullable<NonNullable<Results["session"]>["eyes"]>["left"];
type Props = {
  results: Results;
  right?: string;
  left?: string;
  backendEyes?: Partial<Record<"right" | "left", EyePipelineBundle>>;
  backendStage?: string;
  openReport?: () => void;
};

function adaptBackendScan(b?: EyePipelineBundle): Scan | undefined {
  if (!b || (!b.segmentation && !b.enhanced_url && !b.classification))
    return undefined;
  const seg = b.segmentation;
  const optic = seg?.structures.find((s) => s.id === "optic_disc")?.mask_url;
  const vessels = seg?.structures.find((s) => s.id === "blood_vessels")?.mask_url;
  const lesions = (seg?.structures || [])
    .filter(
      (s) =>
        s.id !== "optic_disc" &&
        s.id !== "blood_vessels" &&
        s.source === "unet_model" &&
        s.detected &&
        s.mask_url,
    )
    .map((s) => ({
      label: { en: s.label },
      explanation: { en: s.note },
      mask: s.mask_url!,
      overlay: s.overlay_url || seg?.combined_overlay_url || b.original_url,
    }));
  return {
    classification: {
      en: b.classification?.classification || "Classification model not configured.",
    },
    calibratedConfidence: b.classification?.confidence ?? undefined,
    recommendation: b.quality?.message ? { en: b.quality.message } : undefined,
    original: b.original_url,
    enhanced: b.enhanced_url || undefined,
    vesselMask: vessels || undefined,
    opticDiscMask: optic || undefined,
    qualityScore: b.quality?.quality_score ?? undefined,
    overlay: seg?.unet_configured ? seg.combined_overlay_url || undefined : undefined,
    gradcam: b.explainability?.overlay_url || b.explainability?.heatmap_url || undefined,
    lesions,
  };
}
const names = [
  "Optic disc",
  "Blood vessels",
  "Microaneurysms",
  "Exudates",
  "Hemorrhages",
  "Neovascularization",
];
const colors = [
  "#365aff",
  "#51617c",
  "#00d8ed",
  "#ffcc00",
  "#ef281c",
  "#9b48ff",
];
const positions = [
  [204, 121],
  [134, 135],
  [130, 97],
  [61, 82],
  [88, 37],
  [171, 185],
];
const paths = [
  "M189 120a15 19 0 1 0 30 0a15 19 0 1 0 -30 0",
  "M204 121Q181 103 169 79T119 46M204 121Q175 124 158 162T78 206M197 120Q146 90 79 90",
  "M126 97a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M71 179a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
  "M53 83q-1 -9 6 -6q6 -9 11 2q4 6 -6 7q-9 6 -11 -3M44 88q-5 -7 2 -6l4 7z",
  "M81 37q3 -8 13 -3q3 7 -8 7zM123 230q2 -7 10 0q3 6 -5 6z",
  "M168 195q7 -16 -8 -21m11 12l10 -8l-1 -6m-9 14l13 3m-20 -12l1 -8",
];
type View =
  "original" | "vessel" | "overlay" | "detail" | "disc" | "report" | "settings";
export default function Analysis(props: Props) {
  const { session, status } = props.results;
  const eyes = status === "complete" ? session?.eyes : undefined;
  const [side, choose] = useState<"left" | "right">("right");
  const [example, setExample] = useState(false);
  const local = !!(props.left || props.right);
  const demo = status === "education" && (!local || example);
  const current =
    side === "right"
      ? eyes?.right || props.right
        ? "right"
        : "left"
      : eyes?.left || props.left
        ? "left"
        : "right";
  const active = demo ? side : current;
  const backendScan = adaptBackendScan(props.backendEyes?.[active]);
  const effectiveScan = demo ? undefined : eyes?.[active] || backendScan;
  const hasRealScan = Boolean(eyes?.[active] || props.backendEyes?.[active]);
  return (
    <main className="lab">
      <div className="lab-top">
        <span>AI Vision Lab</span>
        {props.openReport && (
          <button
            type="button"
            className="lab-report-link"
            onClick={props.openReport}
          >
            <FileText />
            Screening report
          </button>
        )}
        <div className="lab-mode">
          {demo
            ? "Illustrative demo"
            : props.backendStage
              ? props.backendStage
              : hasRealScan
                ? eyes?.[active]
                  ? "Screening results"
                  : "FastAPI analysis"
                : status === "education"
                  ? "Local preview"
                  : status}
        </div>
        {local && status === "education" && (
          <button className="lab-swap" onClick={() => setExample(!example)}>
            {demo ? "My images" : "View demo"}
          </button>
        )}
        <div className="lab-switch">
          {(["left", "right"] as const).map((x) => (
            <button
              key={x}
              disabled={!demo && !eyes?.[x] && !props[x] && !props.backendEyes?.[x]}
              aria-pressed={active === x}
              onClick={() => choose(x)}
            >
              <b>{x === "right" ? "R" : "L"}</b>
              {x === "right" ? "Right" : "Left"} eye
            </button>
          ))}
        </div>
      </div>
      <LabView
        key={String(demo) + active + status + String(Boolean(props.backendEyes?.[active]?.segmentation))}
        demo={demo}
        scan={effectiveScan}
        original={demo ? undefined : effectiveScan?.original || props[active]}
        side={active}
        {...props}
      />
    </main>
  );
}
function LabView({
  demo,
  scan,
  original,
  side,
  results,
  openReport,
}: Props & { demo: boolean; scan: Scan; original?: string; side: string }) {
  const [enhance, change] = useState(false),
    [view, setView] = useState<View>("original"),
    [contrast, setContrast] = useState(false);
  const [model, setModel] = useState(Boolean(demo || original));
  const [unavailable, fail] = useState(false);
  const [surface, chooseSurface] = useState<"original" | "vessel" | "overlay">(
    "original",
  );
  const modal = useRef<HTMLDialogElement>(null);
  const findings = scan?.lesions || [];
  const items = demo
    ? names
    : [
        "Optic disc",
        "Blood vessels",
        ...(findings.length ? findings.map((l) => l.label.en) : names.slice(2)),
      ];
  const available = (i: number) =>
    demo ||
    !!(i === 0
      ? scan?.opticDiscMask
      : i === 1
        ? scan?.vesselMask
        : findings[i - 2]?.mask);
  const [enabled, toggle] = useState(() => items.map((_, i) => available(i)));
  const [selected, select] = useState(
    demo ? 3 : findings.length ? 2 : items.findIndex((_, i) => available(i)),
  );
  const lesion = findings[selected - 2];
  const color = (i: number) => colors[i % colors.length];
  const report =
    results.status === "complete" ? results.session?.report : undefined;
  const status = results.status;
  const note =
    status === "pending" || status === "processing"
      ? "Processing images…"
      : status === "ungradable"
        ? "Image ungradable. Return to screening for recapture."
        : status === "error" || status === "failed"
          ? "Analysis unavailable."
          : scan
            ? "Only supplied layers are shown."
            : "Local preview only. Image analysis requires a connected screening service.";
  function open(v: View) {
    setView(v);
    modal.current?.showModal();
  }
  function inspect(i: number) {
    if (!available(i)) return;
    select(i);
    if (model) chooseSurface("overlay");
    toggle((prev) => prev.map((v, n) => (i === n ? true : v)));
  }
  const count = demo
    ? 3
    : Number(!!scan?.vesselMask) +
      Number(!!scan?.opticDiscMask) +
      Number(!!(findings.length || scan?.overlay));
  const modes = ["original", "vessel", "overlay"] as const;
  const localPreviewLayers = !demo && !scan && !!original;
  const projection = {
    source:
      surface === "original"
        ? enhance
          ? scan?.enhanced || original
          : original
        : surface === "vessel"
          ? scan?.vesselMask || original
          : (!findings.length && scan?.overlay) || original,
    demo,
    left: side === "left",
    vessels: surface === "vessel",
    hasVesselMask: !!scan?.vesselMask,
    localOverlay: localPreviewLayers && surface === "overlay",
    contrast,
    enhanced: surface === "original" && enhance && !scan?.enhanced,
    marks:
      demo && surface === "overlay"
        ? paths.flatMap((path, i) =>
            enabled[i]
              ? [{ path, color: color(i), width: i === selected ? 2.2 : 1.4 }]
              : [],
          )
        : [],
    masks:
      !demo && surface === "overlay"
        ? items.flatMap((_, i) => {
            const url =
              i === 0
                ? scan?.opticDiscMask
                : i === 1
                  ? scan?.vesselMask
                  : findings[i - 2]?.mask;
            return url && enabled[i]
              ? [
                  {
                    url,
                    color: color(i),
                    opacity: i === selected ? 0.88 : 0.58,
                  },
                ]
              : [];
          })
        : [],
  };
  const labels = {
    original: enhance ? "Enhanced fundus" : "Original fundus",
    vessel: "Vessel segmentation",
    overlay: "Lesion overlay",
    detail: "Selected region",
    disc: "Optic disc mask",
    report: "Screening report",
    settings: "Display settings",
  };
  function photo(v: Exclude<View, "settings" | "report">) {
    const src =
      v === "vessel"
        ? scan?.vesselMask
        : v === "disc"
          ? scan?.opticDiscMask
          : v === "detail"
            ? lesion?.overlay ||
              [scan?.opticDiscMask, scan?.vesselMask][selected]
            : v === "original" && enhance
              ? scan?.enhanced || original
              : v === "overlay" && !findings.length
                ? scan?.overlay || original
                : original;
    const has =
      demo ||
      (!!src &&
        (v !== "overlay" ||
          !!(
            findings.length ||
            scan?.overlay ||
            scan?.vesselMask ||
            scan?.opticDiscMask
          )));
    const xy = positions[selected] || positions[3];
    return (
      <span
        className={
          "lab-photo " +
          v +
          (contrast ? " strong" : "") +
          (v === "original" && enhance && !scan?.enhanced ? " enhanced" : "")
        }
      >
        {!has ? (
          <span className="lab-empty">
            <ScanEye />
            {status === "processing" || status === "pending"
              ? "Processing"
              : "Unavailable"}
          </span>
        ) : demo ? (
          <span
            className={"lab-sample " + (side === "left" ? "flip" : "")}
            aria-label="Illustrative sample"
            role="img"
          >
            <span
              className="lab-atlas"
              style={
                v === "detail"
                  ? {
                      transformOrigin: xy[0] / 2.6 + "% " + xy[1] / 2.6 + "%",
                      transform: "scale(3.5)",
                    }
                  : undefined
              }
            />
            {v === "overlay" && (
              <svg viewBox="0 0 260 260">
                {paths.map(
                  (path, i) =>
                    enabled[i] && (
                      <path
                        key={i}
                        d={path}
                        stroke={color(i)}
                        strokeWidth={selected === i ? 2.2 : 1.4}
                        fill="none"
                      />
                    ),
                )}
              </svg>
            )}
          </span>
        ) : (
          <>
            <img src={src} alt={labels[v]} />
            {v === "overlay" &&
              items.map((item, i) => {
                const mask =
                  i === 0
                    ? scan?.opticDiscMask
                    : i === 1
                      ? scan?.vesselMask
                      : findings[i - 2]?.mask;
                return mask && enabled[i] ? (
                  <span
                    key={item + i}
                    className="lab-mask"
                    style={{
                      background: color(i),
                      maskImage: "url(" + JSON.stringify(mask) + ")",
                      opacity: i === selected ? 0.88 : 0.58,
                    }}
                  />
                ) : null;
              })}
          </>
        )}
      </span>
    );
  }
  const tabs = [
    { name: "Retinal analysis", Icon: Eye, go: () => open("original") },
    { name: "Segmentation layers", Icon: Layers, go: () => open("overlay") },
    {
      name: "Screening report",
      Icon: FileText,
      go: () => (openReport ? openReport() : open("report")),
    },
    {
      name: "Image quality",
      Icon: ChartNoAxesColumn,
      go: () => document.getElementById("lab-quality")?.focus(),
    },
    { name: "Display settings", Icon: Settings, go: () => open("settings") },
  ];
  const layers = ["Vessels", "Optic disc", "Lesions"];
  return (
    <>
      <div className="lab-rail" role="navigation" aria-label="Analysis tools">
        {tabs.map(({ name, Icon, go }) => (
          <button
            title={name}
            aria-label={name}
            aria-current={name === "Retinal analysis" ? "page" : undefined}
            onClick={go}
            key={name}
          >
            <Icon />
          </button>
        ))}
      </div>
      <div className="lab-body">
        <div className="lab-left">
          <section className={model ? "lab-diagram model-view" : "lab-diagram"}>
            {model && (
              <>
                <RetinaModel
                  projection={projection}
                  onFallback={() => {
                    fail(true);
                    setModel(false);
                  }}
                />
                <div className="lab-surfaces">
                  <div
                    className="lab-surface-pills"
                    role="group"
                    aria-label="3D surface layers"
                  >
                    {modes.map((v) => {
                      const Icon =
                        v === "original"
                          ? Eye
                          : v === "vessel"
                            ? Network
                            : Layers;
                      return (
                        <button
                          key={v}
                          disabled={
                            !demo &&
                            !localPreviewLayers &&
                            (v === "vessel"
                              ? !scan?.vesselMask
                              : v === "overlay"
                                ? !count
                                : false)
                          }
                          aria-pressed={surface === v}
                          onClick={() => chooseSurface(v)}
                        >
                          <Icon aria-hidden="true" />
                          {labels[v]}
                        </button>
                      );
                    })}
                  </div>
                  <small>
                    {localPreviewLayers && surface !== "original"
                      ? "Illustrative 3D filter preview (not a clinical diagnosis) · Drag to rotate · Scroll to zoom"
                      : "Illustrative 3D projection · Drag to rotate · Scroll or pinch to zoom"}
                  </small>
                </div>
              </>
            )}
            <svg
              className="lab-triangle"
              viewBox="0 0 940 690"
              preserveAspectRatio="none"
              aria-hidden
            >
              <path
                d="M483 30Q544 -45 609 35L935 617Q966 690 884 690H115Q57 690 92 626Z"
                fill="url(#haze)"
              />
              <defs>
                <linearGradient id="haze" x2="0" y2="1">
                  <stop stopColor="#cfd9fc" stopOpacity=".18" />
                  <stop offset="1" stopColor="#c9ccff" stopOpacity=".24" />
                </linearGradient>
              </defs>
            </svg>
            <div className="lab-title">
              <h1>Retinal analysis</h1>
              <button
                disabled={!original && !demo}
                onClick={() => {
                  change(!enhance);
                  chooseSurface("original");
                }}
              >
                <Eye />
                {enhance ? "View original image" : "View enhanced image"}
              </button>
              {unavailable ? (
                <small>3D unavailable · Showing images</small>
              ) : (
                <button
                  disabled={!demo && !original}
                  className="lab-mode-btn"
                  onClick={() => setModel(!model)}
                >
                  {model ? <LayoutGrid /> : <Box />}
                  {model ? "View diagram" : "View 3D model"}
                </button>
              )}
            </div>
            <svg
              className="lab-lines"
              viewBox="0 0 940 690"
              preserveAspectRatio="none"
              aria-hidden
            >
              <path
                d="M478 277Q478 326 451 326H389Q363 326 363 360l-5 -6m5 6l5 -6M596 277Q596 326 623 326H686Q713 326 713 360l-5 -6m5 6l5 -6"
                fill="none"
                stroke="#4062ca"
              />
            </svg>
            <div className="lab-process">
              Retinal
              <br />
              processing
            </div>
            {!model &&
              modes.map((v) => (
                <button
                  className={"lab-node " + v}
                  key={v}
                  onClick={() => open(v)}
                >
                  <strong>{labels[v]}</strong>
                  {photo(v)}
                </button>
              ))}
          </section>
          <section className="lab-card lab-detail">
            <button onClick={() => open("detail")}>
              {photo("detail")}
              <span>
                {demo ? "Selected region (magnified)" : "Selected layer"}
              </span>
            </button>
            <button onClick={() => open("disc")}>
              {photo("disc")}
              <span>Optic disc mask</span>
            </button>
            <div>
              <strong>
                {selected >= 0
                  ? "Selected layer · " + items[selected]
                  : "Retinal processing"}
              </strong>
              <p>
                {demo
                  ? "The magnified view shows the selected area of the sample image."
                  : lesion?.explanation.en || note}
              </p>
            </div>
          </section>
        </div>
        <div className="lab-right">
          <section
            id="lab-quality"
            tabIndex={-1}
            className="lab-card lab-quality"
          >
            <h2>Image quality</h2>
            <p>
              Focus and illumination{" "}
              {demo
                ? ""
                : scan?.qualityScore != null
                  ? " · " + Math.round(scan.qualityScore * 100) + "%"
                  : " · Not assessed"}
            </p>
            <div className={demo || scan?.qualityScore != null ? "scale" : ""}>
              {scan?.qualityScore != null && (
                <i style={{ left: scan.qualityScore * 100 + "%" }} />
              )}
            </div>
          </section>
          <section className="lab-card lab-find">
            <h2>Explore retinal findings</h2>
            <div>
              {items.map((item, i) => (
                <div className="lab-row" key={i}>
                  <button
                    className="lab-toggle"
                    role="switch"
                    aria-checked={enabled[i]}
                    aria-label={item}
                    disabled={!available(i)}
                    onClick={() => {
                      if (model) chooseSurface("overlay");
                      toggle((prev) => prev.map((v, n) => (n === i ? !v : v)));
                    }}
                  >
                    <span />
                  </button>
                  <button
                    className="lab-pick"
                    disabled={!available(i)}
                    aria-pressed={selected === i}
                    onClick={() => inspect(i)}
                  >
                    <svg viewBox="0 0 38 24" style={{ color: color(i) }}>
                      <path
                        d={
                          [
                            "M26 12a7 7 0 1 1-14 0a7 7 0 1 1 14 0",
                            "M2 12h34",
                            "M25 12a6 6 0 1 1-12 0a6 6 0 1 1 12 0",
                            "M6 15Q2 5 16 5 Q27 2 32 13 T23 18 Q8 21 6 15Z",
                            "M5 14Q5 2 19 6 Q34 3 32 17 Q28 22 17 17 Q5 21 5 14Z",
                            "M7 22Q8 10 19 12T32 5M18 12L13 3M22 12L31 20M8 3L9 9L15 12",
                          ][i % 6]
                        }
                        stroke="currentColor"
                        fill="none"
                        strokeWidth="1.7"
                      />
                    </svg>
                    {item}
                    <ChevronRight />
                  </button>
                </div>
              ))}
            </div>
          </section>
          <section className="lab-card lab-layers">
            <h2>Segmentation layers</h2>
            <svg viewBox="0 0 480 174" preserveAspectRatio="none" aria-hidden>
              {[197, 321, 447].map((x, i) => (
                <g key={x}>
                  <path
                    d={
                      "M12 164 C12 " +
                      [65, 12, -42][i] +
                      " " +
                      x +
                      " " +
                      [65, 12, -42][i] +
                      " " +
                      x +
                      " 164"
                    }
                    stroke="currentColor"
                    fill="none"
                  />
                  <circle cx={x} cy="164" r="3.6" />
                </g>
              ))}
              <circle cx="12" cy="164" r="3.6" />
              {[93, 258, 385].map((x) => (
                <circle key={x} cx={x} cy="164" r="3" fill="white" />
              ))}
            </svg>
            <div>
              {layers.map((l, i) => (
                <button
                  key={l}
                  onClick={() =>
                    open((["vessel", "disc", "overlay"] as const)[i])
                  }
                >
                  {l}
                </button>
              ))}
            </div>
            <strong>
              {count} {count === 1 ? "layer" : "layers"}
            </strong>
            <p>{count ? "Select to inspect" : "No segmentation available"}</p>
          </section>
        </div>
      </div>
      <dialog className="lab-modal" ref={modal}>
        <button aria-label="Close" onClick={() => modal.current?.close()}>
          <X />
        </button>
        <h2>{labels[view]}</h2>
        {view === "settings" ? (
          <label>
            <input
              type="checkbox"
              checked={contrast}
              onChange={(e) => setContrast(e.target.checked)}
            />{" "}
            High contrast images
          </label>
        ) : view === "report" ? (
          report ? (
            <a href={report}>Open full report ↗</a>
          ) : (
            <p>{demo ? "Demo only. No patient report." : note}</p>
          )
        ) : (
          photo(view)
        )}
        <p>
          {demo
            ? "Illustrative demo · No patient data"
            : side === "right"
              ? "Right eye"
              : "Left eye"}
        </p>
      </dialog>
    </>
  );
}
