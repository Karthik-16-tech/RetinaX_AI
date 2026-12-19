import { lazy, Suspense, useState, useEffect, useRef } from "react";
import {
  Calendar,
  CalendarCheck,
  Layers,
  CloudUpload,
  Image,
  ArrowRight,
  FileText,
  ExternalLink,
  ChevronRight,
  Network,
  Stethoscope,
  UserRound,
  Menu,
  LayoutDashboard,
  MessageCircle,
  ChartNoAxesColumn,
  X,
  Eye,
} from "lucide-react";
import ScreeningDialog, {
  type Intake,
  type OnComplete,
} from "./components/ScreeningDialog";
import {
  fetchAnalysisBundle,
  loadStoredSessionRefs,
  runFullBackendPipeline,
  type BackendSessionState,
  type TelemedicineBundle,
} from "./api/retinaApi";
import { useScreening } from "./screening";
import "./workspace.css";
const Analysis = lazy(() => import("./Analysis"));
const ClinicalReport = lazy(() => import("./ClinicalReport"));
const Consultation = lazy(() => import("./Consultation"));
const Studio = lazy(() => import("./AIStudio"));
type PageProps = {
  intake?: Intake;
  complete: OnComplete;
  navigate: (path: string) => void;
  analysis: boolean;
  report?: boolean;
  consultation?: boolean;
  studio: boolean;
};
type Panel = "Profile" | "Quality assessment" | "Right eye" | "Left eye";
const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});
function usePhoto(file: FormDataEntryValue | null | undefined) {
  const [url, set] = useState("");
  useEffect(() => {
    if (!(file instanceof File)) {
      set("");
      return;
    }
    const src = URL.createObjectURL(file);
    set(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);
  return file ? url : "";
}
export default function Workspace({
  intake,
  complete,
  navigate,
  studio,
  analysis,
  report = false,
  consultation = false,
}: PageProps) {
  const [screening, open] = useState<"new" | "edit">();
  const [panel, view] = useState<Panel>();
  const dialog = useRef<HTMLDialogElement>(null);
  const results = useScreening();
  const { session, status, reports } = results;
  const eyes = status === "complete" ? session?.eyes : undefined;
  const [backendSession, setBackendSession] = useState<BackendSessionState>(
    () =>
      intake?.backendState || {
        backendConnected: false,
        stageLabel: "",
        processing: false,
        eyes: {},
      },
  );
  const pipelineRanRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (intake?.backendState) {
      setBackendSession(intake.backendState);
      return;
    }
    const stored = loadStoredSessionRefs();
    if (!stored.analysisId || !stored.accessToken) return;
    fetchAnalysisBundle(stored.analysisId, stored.accessToken).then((bundle) => {
      if (!bundle) return;
      setBackendSession({
        analysisId: stored.analysisId,
        accessToken: stored.accessToken,
        backendConnected: true,
        stageLabel: "Analysis ready",
        processing: false,
        eyes: bundle.eyes,
        telemedicine: bundle.telemedicine,
        capabilities: bundle.capabilities,
      });
    });
  }, [intake]);

  const pendingKey = (["right", "left"] as const)
    .filter((s) => backendSession.eyes[s] && !backendSession.eyes[s]!.segmentation)
    .join(",");

  useEffect(() => {
    if (
      !backendSession.backendConnected ||
      !backendSession.analysisId ||
      !backendSession.accessToken ||
      !pendingKey
    )
      return;
    const aid = backendSession.analysisId;
    const tok = backendSession.accessToken;
    const pendingSides = pendingKey
      .split(",")
      .filter((s): s is "right" | "left" => s === "right" || s === "left")
      .filter((s) => !pipelineRanRef.current.has(`${aid}:${s}`));
    if (!pendingSides.length) return;

    pendingSides.forEach((s) => pipelineRanRef.current.add(`${aid}:${s}`));
    let cancelled = false;
    (async () => {
      setBackendSession((p) => ({
        ...p,
        processing: true,
        stageLabel: "Identifying retinal structures...",
      }));
      const updatedEyes: Partial<Record<"right" | "left", typeof backendSession.eyes.right>> = {};
      for (const s of pendingSides) {
        const res = await runFullBackendPipeline({
          analysisId: aid,
          accessToken: tok,
          eyeSide: s,
          onStage: (lbl) => {
            if (!cancelled)
              setBackendSession((p) => ({ ...p, stageLabel: lbl }));
          },
        });
        if (!cancelled && res) updatedEyes[s] = res;
      }
      const fresh = await fetchAnalysisBundle(aid, tok);
      if (!cancelled) {
        setBackendSession((p) => ({
          ...p,
          processing: false,
          stageLabel: "Analysis ready",
          eyes: fresh?.eyes || { ...p.eyes, ...updatedEyes },
          telemedicine: fresh?.telemedicine ?? p.telemedicine,
          capabilities: fresh?.capabilities ?? p.capabilities,
        }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [backendSession.analysisId, backendSession.accessToken, backendSession.backendConnected, pendingKey]);

  const right =
    usePhoto(intake?.data.get("right")) ||
    eyes?.right?.original ||
    backendSession.eyes.right?.original_url;
  const left =
    usePhoto(intake?.data.get("left")) ||
    eyes?.left?.original ||
    backendSession.eyes.left?.original_url;
  const name = String(intake?.data.get("name") || "").trim();
  const date = intake ? dateFormat.format(intake.date) : "";
  const demo = status === "education";
  const activeQa =
    backendSession.eyes.right?.quality || backendSession.eyes.left?.quality;
  const state = (
    {
      education: backendSession.processing
        ? backendSession.stageLabel
        : backendSession.backendConnected
          ? "Backend analysis ready"
          : intake
            ? "Local preview"
            : "No scans yet",
      complete: "Analysis ready",
      processing: "Processing",
      pending: "Processing",
      ungradable: "Recapture needed",
      failed: "Analysis failed",
      error: "Unavailable",
    } as Record<string, string>
  )[status];
  const quality =
    status === "ungradable"
      ? "Ungradable"
      : status === "complete"
        ? "See report"
        : activeQa?.quality_score != null
          ? `${activeQa.headline} · ${Math.round(activeQa.quality_score * 100)}%`
          : status === "pending" || status === "processing"
            ? "Assessment pending"
            : "Not assessed";
  function start() {
    open("new");
  }
  function chat() {
    navigate("/studio");
  }
  function analyze() {
    navigate("/analysis");
  }
  function openReport() {
    navigate("/report");
  }
  function openConsultation() {
    navigate("/consultation");
  }
  useEffect(() => {
    if (panel) dialog.current?.showModal();
  }, [panel]);
  const links: { label: string; go: () => void; Icon: typeof LayoutDashboard }[] = [
    { label: "Dashboard", go: () => navigate("/dashboard"), Icon: LayoutDashboard },
    { label: "AI Studio", go: chat, Icon: MessageCircle },
    { label: "Analysis", go: analyze, Icon: ChartNoAxesColumn },
    { label: "Consultation", go: openConsultation, Icon: Stethoscope },
  ];
  const studioItems = [
    ...links,
    { label: "Profile", go: () => view("Profile"), Icon: UserRound },
  ];
  const activePage = consultation
    ? "Consultation"
    : analysis || report
      ? "Analysis"
      : "Dashboard";
  const studioMenu = (
    <>
      <button
        className="studio-toggle"
        aria-label="Navigation menu"
        popoverTarget="studio-links"
      >
        <Menu />
      </button>
      <div
        id="studio-links"
        popover="auto"
        role="navigation"
        aria-label="Workspace"
      >
        {studioItems.map(({ label, go, Icon }) => (
          <button
            key={label}
            aria-current={label === "AI Studio" ? "page" : undefined}
            onClick={(e) => {
              e.currentTarget.parentElement?.hidePopover();
              go();
            }}
          >
            <Icon />
            {label}
          </button>
        ))}
      </div>
    </>
  );
  const scans = [
    ["Right eye", right, "OD"],
    ["Left eye", left, "OS"],
  ] as const;
  const actions = [
    {
      title: "Quality assessment",
      Icon: Image,
      click: () => view("Quality assessment"),
    },
    { title: "AI explanation", Icon: Network, click: chat },
    {
      title: "Specialist review",
      Icon: Stethoscope,
      click: openConsultation,
    },
  ];
  return (
    <div className="workspace">
      {!studio && (
        <div className="ws-head">
          <a href="/" className="ws-logo" aria-label="RetinaX AI">
            <svg viewBox="0 0 200 112" aria-hidden>
              <defs>
                <linearGradient id="rxEyeTop" x1="12%" y1="78%" x2="88%" y2="18%">
                  <stop offset="0%" stopColor="#02255a" />
                  <stop offset="48%" stopColor="#007ac9" />
                  <stop offset="100%" stopColor="#00e7ff" />
                </linearGradient>
                <linearGradient id="rxEyeBot" x1="88%" y1="22%" x2="12%" y2="82%">
                  <stop offset="0%" stopColor="#022052" />
                  <stop offset="52%" stopColor="#006bb8" />
                  <stop offset="100%" stopColor="#00dcff" />
                </linearGradient>
                <linearGradient id="rxEyeRimA" x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#00eaff" />
                  <stop offset="100%" stopColor="#00b4ff" />
                </linearGradient>
              </defs>
              <path
                fill="url(#rxEyeTop)"
                d="M8 56C48 6 152 6 192 56C166 78 138 90 100 90C127 74 127 38 100 22C66 19 36 33 8 56Z"
              />
              <path
                fill="url(#rxEyeBot)"
                d="M192 56C152 106 48 106 8 56C34 34 62 22 100 22C73 38 73 74 100 90C134 93 164 79 192 56Z"
              />
              <path
                fill="url(#rxEyeRimA)"
                d="M8 56C38 18 72 13 102 22C68 18 36 31 8 56Z"
              />
              <path
                fill="url(#rxEyeRimA)"
                d="M192 56C162 94 128 99 98 90C132 94 164 81 192 56Z"
              />
            </svg>
          </a>
          <div role="navigation" aria-label="Workspace">
            {links.map(({ label, go, Icon }) => (
              <button
                key={label}
                onClick={go}
                aria-current={label === activePage ? "page" : undefined}
              >
                <Icon aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
          <button
            className="ws-user"
            aria-label="Profile"
            onClick={() => view("Profile")}
          >
            <UserRound />
          </button>
        </div>
      )}
      {studio ? (
        <Suspense fallback="Opening studio…">
          <Studio
            menu={studioMenu}
            results={results}
            start={start}
            intake={intake}
            right={right}
            left={left}
            backendEyes={backendSession.eyes}
            navigate={navigate}
            preferred={String(intake?.data.get("language") || "")}
          />
        </Suspense>
      ) : analysis ? (
        <Suspense fallback={<div className="ws-loading">Opening analysis…</div>}>
          <Analysis
            results={results}
            right={right}
            left={left}
            backendEyes={backendSession.eyes}
            backendStage={
              backendSession.processing ? backendSession.stageLabel : undefined
            }
            openReport={openReport}
          />
        </Suspense>
      ) : report ? (
        <Suspense
          fallback={<div className="ws-loading">Opening screening report…</div>}
        >
          <ClinicalReport
            results={results}
            intake={intake}
            right={right}
            left={left}
            backendEyes={backendSession.eyes}
            analysisId={backendSession.analysisId}
            accessToken={backendSession.accessToken}
            telemedicine={backendSession.telemedicine}
            onTelemedicineUpdate={(t: TelemedicineBundle) =>
              setBackendSession((p) => ({ ...p, telemedicine: t }))
            }
            navigate={navigate}
          />
        </Suspense>
      ) : consultation ? (
        <Suspense
          fallback={
            <div className="ws-loading">Opening district consultation…</div>
          }
        >
          <Consultation
            patientName={name}
            analysisId={backendSession.analysisId}
            accessToken={backendSession.accessToken}
            telemedicine={backendSession.telemedicine}
            onTelemedicineUpdate={(t: TelemedicineBundle) =>
              setBackendSession((p) => ({ ...p, telemedicine: t }))
            }
          />
        </Suspense>
      ) : (
        <main className="ws-main">
          <div className="ws-upper">
            <section className="ws-scans">
              <svg
                className="ws-wave"
                viewBox="0 0 900 500"
                preserveAspectRatio="none"
                aria-hidden
              >
                <path
                  fill="#e2efff"
                  d="M0 300Q96 192 270 205C430 211 475 -44 781 32Q510 21 365 340L0 500Z"
                />
                <path
                  fill="#d2e6ff"
                  opacity=".64"
                  d="M0 498Q175 241 380 187T808 44Q527 260 406 404L0 500Z"
                />
                <path
                  fill="#e2efff"
                  opacity=".7"
                  d="M384 484Q635 512 900 205Q831 532 384 484Z"
                />
              </svg>
              <div className="ws-caption">
                <h2>Your retinal scans</h2>
                <p>
                  {date
                    ? "Added " + date
                    : eyes
                      ? "Screening images"
                      : "No images selected"}
                </p>
              </div>
              {scans.map(([side, url, code]) => (
                <button
                  key={side}
                  className={"ws-scan " + code}
                  onClick={() => (url ? view(side) : open("edit"))}
                >
                  {url ? <img src={url} alt={side + " fundus"} /> : <Eye />}
                  <span>
                    {side} ({code})
                  </span>
                </button>
              ))}
            </section>
            <section className="ws-summary">
              <h1>
                {name
                  ? "Welcome back, " + name.split(/\s+/)[0]
                  : "Welcome to RetinaX AI"}
              </h1>
              <div className="ws-cards">
                {[
                  { Icon: Calendar, label: "Latest screening", text: state },
                  { Icon: Layers, label: "Image quality", text: quality },
                  {
                    Icon: CalendarCheck,
                    label: "Next appointment",
                    text: "No booking data",
                  },
                ].map(({ Icon, label, text }) => (
                  <div key={label}>
                    <Icon />
                    <strong>{label}:</strong>
                    {text}
                  </div>
                ))}
              </div>
              <div className="ws-actions">
                <button onClick={start}>
                  <CloudUpload />
                  Start screening
                </button>
                <span>or</span>
                <button onClick={() => open("edit")}>
                  <Image />
                  Upload fundus images
                </button>
              </div>
              <div className="ws-dashboard-links">
                <button className="ws-analysis" onClick={analyze}>
                  <u>View analysis</u>
                  <ArrowRight />
                </button>
                <button className="ws-analysis" onClick={openReport}>
                  <u>Screening report</u>
                  <ArrowRight />
                </button>
              </div>
            </section>
          </div>
          <div className="ws-lower">
            <section>
              <h2>Screening history</h2>
              <div className="ws-table">
                <table>
                  <thead>
                    <tr>
                      {[
                        "Scan",
                        "Image date",
                        "Eyes",
                        "Review status",
                        "Report",
                      ].map((x) => (
                        <th key={x}>{x}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(intake || eyes) && (
                      <tr>
                        <td>
                          <div>
                            {scans.map(
                              ([side, src]) =>
                                src && <img key={side} src={src} alt={side} />,
                            )}
                          </div>
                        </td>
                        <td>{date || "—"}</td>
                        <td>
                          {scans
                            .filter((s) => s[1])
                            .map((s) => s[2])
                            .join(" / ") || "—"}
                        </td>
                        <td>
                          <span>{state}</span>
                        </td>
                        <td>
                          {eyes && session?.report ? (
                            <a href={session.report}>
                              <FileText />
                              Open report
                              <ExternalLink />
                            </a>
                          ) : (
                            <button onClick={analyze}>
                              {demo ? "View preview" : "View status"}
                            </button>
                          )}
                        </td>
                      </tr>
                    )}
                    {reports
                      .filter((r) => r.report !== session?.report)
                      .map((r) => (
                        <tr key={r.report}>
                          <td>
                            <FileText />
                          </td>
                          <td>{r.date}</td>
                          <td>—</td>
                          <td>{r.verified || "Review unavailable"}</td>
                          <td>
                            <a href={r.report}>
                              Open report <ExternalLink />
                            </a>
                          </td>
                        </tr>
                      ))}
                    {!intake && !eyes && !reports.length && (
                      <tr>
                        <td colSpan={5}>No screening history available.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
            <section className="ws-next">
              <h2>Next steps</h2>
              {actions.map(({ title, Icon, click }) => (
                <button key={title} onClick={click}>
                  <span>
                    <Icon />
                  </span>
                  {title}
                  <ChevronRight />
                </button>
              ))}
            </section>
          </div>
        </main>
      )}
      {screening && (
        <ScreeningDialog
          initial={screening === "edit" ? intake : undefined}
          close={() => open(undefined)}
          complete={(entry) => {
            open(undefined);
            complete(entry);
          }}
        />
      )}
      <dialog
        className="ws-popup"
        ref={dialog}
        onClose={() => view(undefined)}
        aria-label={panel}
      >
        <button
          aria-label="Close"
          className="float-right"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
        <h2>{panel}</h2>
        {panel === "Profile" ? (
          <>
            <p>
              {name || "Guest"} ·{" "}
              {String(intake?.data.get("language") || "English")}
            </p>
            <a href="/">End session</a>
          </>
        ) : panel === "Right eye" || panel === "Left eye" ? (
          <img alt={panel} src={panel === "Right eye" ? right : left} />
        ) : (
          <>
            <p>
              {activeQa
                ? `${activeQa.message}${backendSession.analysisId ? ` (ID: ${backendSession.analysisId})` : ""}`
                : demo
                  ? "Local preview only. No images were submitted for analysis."
                  : state}
            </p>
            <div className="ws-photos">
              {scans.map(
                ([side, src, code]) =>
                  src && (
                    <figure key={side}>
                      <img alt={side} src={src} />
                      <figcaption>
                        {side} ({code})
                      </figcaption>
                    </figure>
                  ),
              )}
            </div>
            {eyes && session?.report && (
              <a href={session.report}>Open report ↗</a>
            )}
          </>
        )}
      </dialog>
    </div>
  );
}
