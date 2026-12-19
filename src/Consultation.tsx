import { useEffect, useRef, useState } from "react";
import {
  ChevronUp,
  ChevronDown,
  ArrowRight,
  FileSpreadsheet,
  Printer,
  Download,
  X,
  Activity,
  Clock,
  CheckCircle2,
} from "lucide-react";
import DistrictGlobe3D, {
  defaultUserLocation,
  type TreatmentHub,
} from "./DistrictGlobe3D";
import DistrictTerrain3D from "./DistrictTerrain3D";
import {
  createTelemedicineReferral,
  type TelemedicineBundle,
} from "./api/retinaApi";
import "./consultation.css";

type Consultant = {
  id: string;
  name: string;
  role: string;
  facility: string;
  landmarkId: string;
  status: "Available" | "In Session";
  wait: string;
  cta: string;
};

const consultants: Consultant[] = [
  {
    id: "elena",
    name: "Dr. Elena Chen",
    role: "Ophthalmologist",
    facility: "Miyun Central Referral",
    landmarkId: "miyun",
    status: "Available",
    wait: "0 min wait",
    cta: "Connect Now →",
  },
  {
    id: "marcus",
    name: "Dr. Marcus Vance",
    role: "Retina Specialist",
    facility: "Telemedicine Tower",
    landmarkId: "tele-tower",
    status: "In Session",
    wait: "12 min wait",
    cta: "Queue →",
  },
  {
    id: "sarah",
    name: "Dr. Sarah Lin",
    role: "Consultant",
    facility: "Community Centre B",
    landmarkId: "centre-b",
    status: "Available",
    wait: "2 min wait",
    cta: "Connect Now →",
  },
];

const pipelineStages = [
  { label: "Rural Screening Centre", ai: "0.1 s", conv: "3.5 s" },
  { label: "RetinaX AI Classifier", ai: "1.2 s", conv: "18.4 s" },
  { label: "Referral Queue", ai: "0.5 s", conv: "14.0 s" },
  { label: "Specialist Review", ai: "25.0 s", conv: "420.0 s" },
];

export default function Consultation({
  patientName,
  analysisId,
  accessToken,
  telemedicine,
  onTelemedicineUpdate,
}: {
  patientName?: string;
  analysisId?: string;
  accessToken?: string;
  telemedicine?: TelemedicineBundle | null;
  onTelemedicineUpdate?: (t: TelemedicineBundle) => void;
}) {
  const [view, setView] = useState<"globe" | "hub">("globe");
  const [simMode, setSimMode] = useState<"ai" | "conventional">("ai");
  const [pipelineOpen, setPipelineOpen] = useState(true);
  const [selectedLandmark, setSelectedLandmark] = useState("hub-a");
  const [activeHubName, setActiveHubName] = useState("District Hub A");
  const [userLoc, setUserLoc] = useState(defaultUserLocation);
  const [locating, setLocating] = useState(false);

  function locateUser() {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLoc({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          label: "Your exact location",
        });
        setLocating(false);
      },
      () => setLocating(false),
      { timeout: 6000 },
    );
  }

  function openHub(hub?: TreatmentHub) {
    if (hub) setActiveHubName(hub.name);
    setView("hub");
  }
  const [modal, setModal] = useState<
    | { kind: "connect"; doctor: Consultant }
    | { kind: "assumptions" }
    | { kind: "report" }
    | null
  >(null);
  const [queuedIds, setQueuedIds] = useState<Record<string, boolean>>({});
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (modal) dialog.current?.showModal();
  }, [modal]);

  function downloadDistrictReport() {
    const payload = {
      hub: "District Hub A — Miyun District Hub Complex",
      mode: simMode === "ai" ? "AI-assisted" : "Conventional",
      ruralCentresConnected: 24,
      screenedToday: 1480,
      referralsRouted: 42,
      specialistResponse: "< 30 s",
      triageDelay: simMode === "ai" ? "1.2 s" : "18.4 s",
      capacity: "45/hr",
      networkLatency: "18 ms",
      patient: patientName || "District cohort",
      generatedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "retinax-district-referral-report.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  if (view === "globe") {
    return (
      <main className="di-shell di-globe-view">
        <div className="di-top-bar">
          <div className="di-top-left">
            <div className="di-title-row">
              <strong>RetinaX AI</strong>
              <span className="di-eye-badge" aria-hidden>
                <svg viewBox="0 0 24 14" fill="none">
                  <path
                    d="M1.5 7C4.8 2.2 19.2 2.2 22.5 7C19.2 11.8 4.8 11.8 1.5 7Z"
                    stroke="#2563EB"
                    strokeWidth="1.6"
                  />
                  <circle cx="12" cy="7" r="2.6" fill="#2563EB" />
                </svg>
              </span>
            </div>
            <h1>District Intelligence</h1>
            <small>
              {telemedicine
                ? `Simulink Simulation (${telemedicine.simulation_source}) · Distinguished from clinical service`
                : "Simulink Simulation · Distinguished from clinical service"}
            </small>
          </div>

          <div className="di-top-right">
            <div className="di-route-pill">
              <b>RUR</b> Rural Hub <ArrowRight aria-hidden="true" /> <b>CTR</b>{" "}
              Specialist Center
            </div>
            <div className="di-top-sub">
              <span className="di-sim-dot" />
              Simulation
              <button
                type="button"
                className="di-zoom-hub-btn"
                onClick={() => setView("hub")}
              >
                Open District Hub A →
              </button>
            </div>
          </div>
        </div>

        <DistrictGlobe3D
          mode={simMode}
          userLoc={userLoc}
          locating={locating}
          onLocateUser={locateUser}
          onSelectHubA={openHub}
        />

        <div className="di-overlay-bottom">
          <div className="di-left-col">
            <div className="di-delay-stat">
              <div className="di-big-num">
                {simMode === "ai" ? "1.2" : "18.4"} <span>s</span>
              </div>
              <small>Image processing delay · Telemedicine active</small>
            </div>

            <div className="di-throughput-box">
              <div className="di-tp-head">
                <span>Throughput</span>
                <b>
                  {simMode === "ai" ? "56k msg/s · 18.6%" : "19k msg/s · 6.4%"}
                </b>
              </div>
              <svg
                className="di-sparkline"
                viewBox="0 0 260 44"
                preserveAspectRatio="none"
                aria-hidden
              >
                <defs>
                  <linearGradient id="diSparkFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.32" />
                    <stop offset="100%" stopColor="#60a5fa" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                <path
                  d={
                    simMode === "ai"
                      ? "M0 30 Q22 36 44 26 T88 18 T132 24 T176 16 T220 22 T260 12 L260 44 L0 44 Z"
                      : "M0 36 Q28 38 56 34 T112 31 T168 35 T224 30 T260 32 L260 44 L0 44 Z"
                  }
                  fill="url(#diSparkFill)"
                />
                <path
                  d={
                    simMode === "ai"
                      ? "M0 30 Q22 36 44 26 T88 18 T132 24 T176 16 T220 22 T260 12"
                      : "M0 36 Q28 38 56 34 T112 31 T168 35 T224 30 T260 32"
                  }
                  fill="none"
                  stroke="#3b82f6"
                  strokeWidth="2"
                />
              </svg>
              <div className="di-tp-axis">
                <span>LON</span>
                <button
                  type="button"
                  onClick={() =>
                    setSimMode((m) => (m === "ai" ? "conventional" : "ai"))
                  }
                >
                  {simMode === "ai" ? "AI vs Conventional" : "Conventional mode"}
                </button>
                <span>TYO</span>
              </div>
            </div>

            <div className="di-pipeline-card">
              <button
                type="button"
                className="di-pipeline-toggle"
                onClick={() => setPipelineOpen((o) => !o)}
              >
                <div>
                  <strong>Simulink Pipeline</strong>
                  <span>4 stages</span>
                </div>
                {pipelineOpen ? <ChevronUp /> : <ChevronDown />}
              </button>
              {pipelineOpen && (
                <ul>
                  {pipelineStages.map((s) => {
                    const live = telemedicine?.stages.find((x) =>
                      x.stage.toLowerCase().includes(s.label.split(" ")[0].toLowerCase()),
                    );
                    return (
                      <li key={s.label}>
                        <span>
                          <i />
                          {s.label}
                        </span>
                        <b>
                          {live && simMode === "ai"
                            ? `${live.ai_latency_s.toFixed(1)} s`
                            : live && simMode === "conventional"
                              ? `${live.conventional_latency_s.toFixed(1)} s`
                              : simMode === "ai"
                                ? s.ai
                                : s.conv}
                        </b>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          <div className="di-right-col">
            <div className="di-stat-grid">
              <div>
                <strong>1,480</strong>
                <span>Screened / day</span>
              </div>
              <div>
                <strong>{simMode === "ai" ? "84%" : "52%"}</strong>
                <span>Specialist avail.</span>
              </div>
              <div>
                <strong>{simMode === "ai" ? "14" : "68"}</strong>
                <span>Referral queue</span>
              </div>
              <div>
                <strong>{simMode === "ai" ? "45/hr" : "12/hr"}</strong>
                <span>Telemed capacity</span>
              </div>
            </div>
            <div className="di-right-links">
              <button
                type="button"
                onClick={() =>
                  setSimMode((m) => (m === "ai" ? "conventional" : "ai"))
                }
              >
                {simMode === "ai"
                  ? "Conventional vs AI-assisted"
                  : "Switch to AI-assisted"}
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() => setModal({ kind: "assumptions" })}
              >
                Simulink assumptions
              </button>
            </div>
          </div>
        </div>

        <dialog ref={dialog} className="di-modal" onClose={() => setModal(null)}>
          <button
            type="button"
            className="di-modal-close"
            aria-label="Close"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
          {modal?.kind === "assumptions" && (
            <div className="di-modal-body">
              <h2>Simulink District-Throughput Assumptions</h2>
              <ul>
                <li>24 connected rural fundus screening centres feeding District Hub A.</li>
                <li>AI-assisted triage delay: 1.2 s automated quality gate + ICDR 0–4 inference vs 18.4 s manual pre-check.</li>
                <li>Grad-CAM overlays support &lt;30 s specialist review (25.0 s target median), scaling capacity to 45 consults/hr.</li>
              </ul>
            </div>
          )}
        </dialog>
      </main>
    );
  }

  return (
    <main className="di-shell di-hub-view">
      {/* Header & Navigation */}
      <div className="di-hub-header">
        <div className="di-hub-header-left">
          <div className="di-hub-brand-line">
            <span className="di-eye-badge" aria-hidden>
              <svg viewBox="0 0 24 14" fill="none">
                <path
                  d="M1.5 7C4.8 2.2 19.2 2.2 22.5 7C19.2 11.8 4.8 11.8 1.5 7Z"
                  stroke="#2563EB"
                  strokeWidth="1.6"
                />
                <circle cx="12" cy="7" r="2.6" fill="#2563EB" />
              </svg>
            </span>
            <strong>RetinaX AI</strong>
            <span className="di-sep" />
            <span>District Intelligence</span>
            <span className="di-sep" />
            <span className="di-room-name">
              {activeHubName} — Specialist Consultant Room
            </span>
          </div>
          <div className="di-breadcrumb" role="navigation" aria-label="District breadcrumb">
            <button type="button" onClick={() => setView("globe")}>
              Simulation
            </button>
            <span>&gt;</span>
            <button
              type="button"
              onClick={() => setSelectedLandmark("hub-a")}
            >
              District Hub A
            </button>
            <span>&gt;</span>
            <b>Consultants Near Me</b>
          </div>
        </div>

        <div className="di-hub-header-right">
          <div className="di-route-pill">
            <b>RUR</b> Rural Hub <ArrowRight aria-hidden="true" /> <b>CTR</b>{" "}
            Specialist Center
          </div>
          <span className="di-live-badge">
            <i />
            Consultants: Active (8 Available) • Live Session
          </span>
        </div>
      </div>

      {/* Main 65 / 35 Split */}
      <div className="di-hub-grid">
        <section className="di-card di-terrain-card">
          <div className="di-terrain-head">
            <div>
              <h2>Miyun District Hub Complex &amp; Nearby Facilities</h2>
              <p>
                Zoomed view: 3D Urban Terrain — Nearby Consultation Network
              </p>
            </div>
            <button
              type="button"
              className="di-back-globe"
              onClick={() => setView("globe")}
            >
              ← Globe Simulation
            </button>
          </div>
          <DistrictTerrain3D
            selectedLandmark={selectedLandmark}
            onSelectLandmark={setSelectedLandmark}
          />
        </section>

        <aside className="di-hub-side">
          <section className="di-card">
            <div className="di-card-head">
              <h3>Specialist Consultants Near Me</h3>
              <span>3 closest</span>
            </div>
            <div className="di-consultant-list">
              {consultants.map((doc) => {
                const connected = queuedIds[doc.id];
                const isAvailable = doc.status === "Available";
                return (
                  <div
                    key={doc.id}
                    className={
                      "di-consultant-item" +
                      (selectedLandmark === doc.landmarkId ? " selected" : "")
                    }
                    onMouseEnter={() => setSelectedLandmark(doc.landmarkId)}
                  >
                    <div>
                      <strong>{doc.name}</strong>
                      <p>
                        {doc.role} — {doc.facility}
                      </p>
                      <div className="di-doc-meta">
                        <span
                          className={
                            "di-status-pill " +
                            (isAvailable ? "avail" : "busy")
                          }
                        >
                          {doc.status}
                        </span>
                        <small>{doc.wait}</small>
                      </div>
                    </div>
                    <button
                      type="button"
                      className={
                        "di-doc-btn " + (isAvailable ? "connect" : "queue")
                      }
                      onClick={async () => {
                        setSelectedLandmark(doc.landmarkId);
                        setQueuedIds((q) => ({ ...q, [doc.id]: true }));
                        setModal({ kind: "connect", doctor: doc });
                        if (analysisId && accessToken && !analysisId.startsWith("LOCAL")) {
                          const updated = await createTelemedicineReferral({
                            analysisId,
                            accessToken,
                            facility: doc.facility,
                            notes: `Requested tele-consult with ${doc.name}`,
                          });
                          if (updated) onTelemedicineUpdate?.(updated);
                        }
                      }}
                    >
                      {connected ? "Connected ✓" : doc.cta}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="di-card di-metrics-card">
            <h3>District Hub A Live Telehealth Queue</h3>
            <div className="di-mini-stats">
              <div>
                <small>Patients waiting</small>
                <strong>4</strong>
              </div>
              <div>
                <small>Avg consult time</small>
                <strong>8.5 min</strong>
              </div>
              <div>
                <small>Active tele-consults</small>
                <strong>3</strong>
              </div>
            </div>
          </section>

          <section className="di-card di-metrics-card">
            <h3>Simulink Referral Metrics</h3>
            <div className="di-mini-stats four">
              <div>
                <small>Triage delay</small>
                <strong>
                  {telemedicine
                    ? `${telemedicine.total_pipeline_delay_s} s`
                    : "1.2 s"}
                </strong>
              </div>
              <div>
                <small>Capacity</small>
                <strong>
                  {telemedicine ? `${telemedicine.throughput_per_hour}/hr` : "45/hr"}
                </strong>
              </div>
              <div>
                <small>Latency</small>
                <strong>
                  {telemedicine ? `${telemedicine.network_latency_ms} ms` : "18 ms"}
                </strong>
              </div>
              <div>
                <small>Review status</small>
                <strong>
                  {telemedicine?.specialist_review_status === "reviewed"
                    ? "Verified"
                    : "Pending"}
                </strong>
              </div>
            </div>
          </section>
        </aside>
      </div>

      {/* Bottom Unified Analytics Bar */}
      <div className="di-card di-bottom-bar">
        <div className="di-bottom-metrics">
          <div>
            <small>Rural Centres Connected</small>
            <strong>24</strong>
          </div>
          <div>
            <small>Screened today</small>
            <strong>1,480</strong>
          </div>
          <div>
            <small>Referrals routed</small>
            <strong>42</strong>
          </div>
          <div>
            <small>Specialist Response</small>
            <strong>&lt; 30 s</strong>
          </div>
        </div>
        <button
          type="button"
          className="di-report-btn"
          onClick={() => setModal({ kind: "report" })}
        >
          <FileSpreadsheet />
          Generate District Referral Report
        </button>
      </div>

      <dialog ref={dialog} className="di-modal" onClose={() => setModal(null)}>
        <button
          type="button"
          className="di-modal-close"
          aria-label="Close"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>

        {modal?.kind === "connect" && (
          <div className="di-modal-body">
            <div className="di-modal-badge">
              <CheckCircle2 />
              {modal.doctor.status === "Available"
                ? "Teleconsultation Room Ready"
                : "Added to Priority Specialist Queue"}
            </div>
            <h2>{modal.doctor.name}</h2>
            <p>
              {modal.doctor.role} · {modal.doctor.facility}
            </p>
            <div className="di-modal-rows">
              <div>
                <span>
                  <Activity /> Source Node
                </span>
                <strong>District Hub A (Miyun Screening Complex)</strong>
              </div>
              <div>
                <span>
                  <Clock /> Estimated Wait
                </span>
                <strong>{modal.doctor.wait}</strong>
              </div>
              <div>
                <span>Patient / Session</span>
                <strong>
                  {analysisId || patientName || "PSS-2025-001784"}
                  {telemedicine?.referral_id ? ` · ${telemedicine.referral_id}` : ""}
                </strong>
              </div>
            </div>
          </div>
        )}

        {modal?.kind === "report" && (
          <div className="di-modal-body">
            <h2>District Referral Summary Report</h2>
            <div className="di-modal-rows">
              <div>
                <span>Hub Node</span>
                <strong>District Hub A (24 rural centres)</strong>
              </div>
              <div>
                <span>Daily Screened Throughput</span>
                <strong>1,480 / day (45/hr telemed capacity)</strong>
              </div>
              <div>
                <span>Referrals Routed</span>
                <strong>42 referable DR (ICDR 2+)</strong>
              </div>
              <div>
                <span>Specialist Response Target</span>
                <strong>&lt; 30 s (1.2 s triage · 18 ms latency)</strong>
              </div>
            </div>
            <div className="di-modal-actions">
              <button type="button" onClick={() => window.print()}>
                <Printer />
                Print / Save PDF
              </button>
              <button type="button" onClick={downloadDistrictReport}>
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
