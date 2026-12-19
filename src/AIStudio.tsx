import { Brand } from "./components/Navbar";
import { useEffect, useMemo, useState, useRef } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Mic,
  Paperclip,
  Pause,
  Play,
  Send,
  Volume2,
  X,
  AudioLines,
  BookOpen,
  ChartNoAxesColumn,
  FileText,
} from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";

import { VoiceOrb } from "./components/VoiceOrb";
import ParticleRetina, {
  type PatientAnnotation,
} from "./components/ParticleRetina";
import { type Intake } from "./components/ScreeningDialog";
import { type EyePipelineBundle } from "./api/retinaApi";
import {
  type PatientMasks,
  type StudioMode,
  type StructureId,
} from "./patientRetinaData";
import {
  applyClaheToCanvas,
  drawFittedImage,
  paintLocalLayer,
} from "./retinalFilters";
import { useScreening, useVoice } from "./screening";
import "./voice.css";
import "./studio.css";
const capture = import.meta.env.VITE_SCREENING_URL;
const headings = [
  "The human eye",
  "Inside the eye",
  "Retinal vessels",
  "Highlighted regions",
  "Screening results",
];
const labels = {
  original: "Original",
  enhanced: "CLAHE Enhanced",
  overlay: "Segmentation",
  gradcam: "Grad-CAM",
};
const findingSpecs: readonly {
  id: Exclude<StructureId, "complete">;
  tag: number;
  label: string;
  color: string;
  path: string;
  severity: string;
  summary: string;
}[] = [
  {
    id: "optic-disc",
    tag: 1,
    label: "Optic disc",
    color: "#facc15",
    path: "M26 12a7 7 0 1 1-14 0a7 7 0 1 1 14 0",
    severity: "Yellowish-white nerve head · Exit point to the brain",
    summary:
      "Connects the optic nerve to the retina to transmit visual signals to the brain. Checked for crisp margins and abnormal disc vessels.",
  },
  {
    id: "vessels",
    tag: 2,
    label: "Blood vessels",
    color: "#cbd5e1",
    path: "M2 12h34",
    severity: "Black vascular network on light silver retina",
    summary:
      "Branching retinal arterioles and veins supply oxygen and nutrients. Isolated in black over silver retinal tissue for clear vascular contrast.",
  },
  {
    id: "microaneurysms",
    tag: 3,
    label: "Microaneurysms",
    color: "#f87171",
    path: "M25 12a6 6 0 1 1-12 0a6 6 0 1 1 12 0",
    severity: "Deep-red focal capillary bulges · Earliest DR sign (ICDR 1+)",
    summary:
      "Tiny sac-like bulges in weakened capillary walls caused by elevated blood sugar—typically the earliest sign of diabetic retinopathy.",
  },
  {
    id: "exudates",
    tag: 4,
    label: "Exudates",
    color: "#fbbf24",
    path: "M6 15Q2 5 16 5 Q27 2 32 13 T23 18 Q8 21 6 15Z",
    severity: "Yellow & golden-white lipid deposits · ICDR Level 2+",
    summary:
      "Irregular yellow and golden-white lipid deposits left behind in retinal tissue when damaged blood vessels leak fluid.",
  },
  {
    id: "hemorrhages",
    tag: 5,
    label: "Hemorrhages",
    color: "#ef4444",
    path: "M5 14Q5 2 19 6 Q34 3 32 17 Q28 22 17 17 Q5 21 5 14Z",
    severity: "Dark-red & maroon blood spots · ICDR Level 2–3",
    summary:
      "Dark-red and maroon dot or blot hemorrhages where damaged retinal blood vessels leak blood into surrounding retinal layers.",
  },
  {
    id: "neovascularization",
    tag: 6,
    label: "Neovascularization",
    color: "#a78bfa",
    path: "M7 22Q8 10 19 12T32 5M18 12L13 3M22 12L31 20M8 3L9 9L15 12",
    severity: "Violet fragile vessel tufts · Proliferative DR (ICDR 4)",
    summary:
      "Insufficient retinal oxygen triggers fragile, abnormal new blood vessels that branch separately above normal black vessels and risk bleeding.",
  },
];

const icdrLevels = [
  { grade: 0, label: "No DR" },
  { grade: 1, label: "Mild" },
  { grade: 2, label: "Moderate" },
  { grade: 3, label: "Severe" },
  { grade: 4, label: "PDR" },
] as const;

function useStudioImageLayers(
  src: string | undefined,
  layers: boolean[],
  skipClahe: boolean,
  skipVessel: boolean,
) {
  const [urls, setUrls] = useState({ clahe: "", vessel: "", overlay: "" });
  const imgRef = useRef<HTMLImageElement | null>(null);
  const srcRef = useRef<string | undefined>(undefined);
  const layerKey = layers.map((v) => (v ? "1" : "0")).join("");

  useEffect(() => {
    if (!src) {
      imgRef.current = null;
      srcRef.current = undefined;
      setUrls({ clahe: "", vessel: "", overlay: "" });
      return;
    }
    let alive = true;
    let timerId = 0;
    const render = (img: HTMLImageElement) => {
      if (!alive) return;
      timerId = window.setTimeout(() => {
        if (!alive) return;
        const size = 256;
        const c = document.createElement("canvas");
        c.width = c.height = size;
        const ctx = c.getContext("2d");
        if (!ctx) return;

        let clahe = "";
        if (!skipClahe) {
          drawFittedImage(ctx, img, size);
          applyClaheToCanvas(ctx, size);
          clahe = c.toDataURL("image/png");
        }

        let vessel = "";
        if (!skipVessel) {
          drawFittedImage(ctx, img, size);
          paintLocalLayer(ctx, size, "vessel", layers, size);
          vessel = c.toDataURL("image/png");
        }

        drawFittedImage(ctx, img, size);
        paintLocalLayer(ctx, size, "overlay", layers, size);
        const overlay = c.toDataURL("image/png");

        setUrls({ clahe, vessel, overlay });
      }, 20);
    };

    if (imgRef.current && srcRef.current === src) {
      render(imgRef.current);
    } else {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        if (!alive) return;
        imgRef.current = img;
        srcRef.current = src;
        render(img);
      };
      img.src = src;
    }

    return () => {
      alive = false;
      window.clearTimeout(timerId);
    };
  }, [src, layerKey, skipClahe, skipVessel]);

  return urls;
}
export default function Studio({
  menu,
  start,
  preferred,
  results,
  intake,
  right,
  left,
  backendEyes,
  navigate,
}: {
  menu: React.ReactNode;
  start: () => void;
  preferred: string;
  results: ReturnType<typeof useScreening>;
  intake?: Intake;
  right?: string;
  left?: string;
  backendEyes?: Partial<Record<"right" | "left", EyePipelineBundle>>;
  navigate?: (path: string) => void;
}) {
  const { session, reports, status } = results;
  const [step, set] = useState(0),
    [play, run] = useState(false),
    [tab, show] = useState("Explanation"),
    [panel, toggle] = useState(true),
    [orb, voiceVisible] = useState(true);
  const [side, choose] = useState<"left" | "right">("right"),
    [lang, language] = useState<"en" | "te" | "hi">(
      preferred === "తెలుగు" ? "te" : preferred === "हिन्दी" ? "hi" : "en",
    ),
    [region, select] = useState(0),
    [msg, say] = useState(""),
    [input, type] = useState("");
  const [big, expand] = useState(""),
    dialog = useRef<HTMLDialogElement>(null);
  const reduced = useReducedMotion(),
    voice = useVoice(lang, say);
  const tr = (en: string, te: string, hi: string) => ({ en, te, hi })[lang];
  const text = (o: { en: string; te?: string; hi?: string }) => o[lang] || o.en;
  const eyes = status === "complete" ? session?.eyes : undefined;
  const uploaded = { left, right };
  const hasUploaded = !!(right || left || backendEyes?.right || backendEyes?.left);
  const hasPatient = !!(intake || eyes || hasUploaded);
  const [anatomyMode, setAnatomyMode] = useState(false);
  const showPatient = hasPatient && !anatomyMode;
  const hasEye = (x: "left" | "right") =>
    !!(eyes?.[x] || backendEyes?.[x] || uploaded[x]);
  const current = hasEye(side) ? side : hasEye("left") ? "left" : "right";
  const eye = eyes?.[current],
    backendEye = backendEyes?.[current],
    lesion = eye?.lesions[region];
  const activeOriginal =
    eye?.original ||
    uploaded[current] ||
    (backendEye?.original_url && !backendEye.original_url.startsWith("blob:")
      ? backendEye.original_url
      : undefined);
  const [layerEnabled, setLayerEnabled] = useState([
    true,
    true,
    true,
    true,
    true,
    true,
  ]);
  const [selectedFinding, setSelectedFinding] = useState(1);
  const [eyeStage, setEyeStage] = useState<"full" | "expand" | "retina">("full");
  const stageTimerRef = useRef<number | null>(null);
  const [studioMode, setStudioMode] = useState<StudioMode>("your-retina");
  const [activeStructure, setActiveStructure] =
    useState<StructureId>("complete");
  const [scanMeta, setScanMeta] = useState<{
    detectedInScan: Record<number, boolean>;
    hasClinicalMasks: boolean;
  }>({ detectedInScan: {}, hasClinicalMasks: false });
  const [particleMode, setParticleMode] = useState<
    "original" | "clahe" | "vessel" | "overlay" | null
  >(null);
  const backendVesselMask = backendEye?.segmentation?.structures.find(
    (s) => s.id === "blood_vessels",
  )?.mask_url;
  const backendDiscMask = backendEye?.segmentation?.structures.find(
    (s) => s.id === "optic_disc",
  )?.mask_url;
  const filters = useStudioImageLayers(
    activeOriginal,
    layerEnabled,
    Boolean(eye?.enhanced || backendEye?.enhanced_url),
    Boolean(eye?.vesselMask || backendVesselMask),
  );
  const enhancedImage =
    eye?.enhanced || backendEye?.enhanced_url || filters.clahe;
  const vesselImage = eye?.vesselMask || backendVesselMask || filters.vessel;
  const overlayImage =
    lesion?.overlay ||
    eye?.overlay ||
    filters.overlay ||
    backendEye?.segmentation?.combined_overlay_url ||
    undefined;
  const patientMasks = useMemo<PatientMasks | undefined>(() => {
    if (eye) {
      return {
        opticDiscMask: eye.opticDiscMask,
        vesselMask: eye.vesselMask,
        lesions: eye.lesions.map((l) => ({
          label: { en: l.label.en },
          mask: l.mask,
        })),
      };
    }
    if (backendEye?.segmentation) {
      const seg = backendEye.segmentation;
      return {
        opticDiscMask: backendDiscMask || undefined,
        vesselMask: backendVesselMask || undefined,
        lesions: seg.unet_configured
          ? seg.structures
              .filter(
                (s) =>
                  s.id !== "optic_disc" &&
                  s.id !== "blood_vessels" &&
                  s.source === "unet_model" &&
                  s.detected &&
                  s.mask_url,
              )
              .map((s) => ({ label: { en: s.label }, mask: s.mask_url! }))
          : [],
      };
    }
    return undefined;
  }, [eye, backendEye, backendDiscMask, backendVesselMask]);
  useEffect(() => {
    return () => {
      if (stageTimerRef.current !== null) {
        window.clearTimeout(stageTimerRef.current);
      }
    };
  }, []);
  const particleImage =
    !showPatient || eyeStage !== "retina"
      ? undefined
      : particleMode === "clahe" && enhancedImage
        ? enhancedImage
        : activeOriginal;
  const patientName = String(intake?.data.get("name") || "").trim();
  const patientAge = String(intake?.data.get("age") || "").trim();
  const diabetes = String(intake?.data.get("diabetes") || "").trim();
  const duration = String(intake?.data.get("duration") || "").trim();
  const vision = String(intake?.data.get("vision") || "").trim();
  const previous = String(intake?.data.get("previous") || "").trim();
  const conditions = String(intake?.data.get("conditions") || "").trim();
  const name =
    current === "left"
      ? tr("Left eye", "ఎడమ కన్ను", "बाईं आँख")
      : tr("Right eye", "కుడి కన్ను", "दाईं आँख");
  const result = eye
    ? [
        name,
        tr("AI estimate", "ఏఐ అంచనా", "एआई अनुमान"),
        text(eye.classification),
        eye.recommendation && text(eye.recommendation),
      ]
        .filter(Boolean)
        .join(". ")
    : tr(
        "No completed screening result is available.",
        "పరీక్ష ఫలితం అందుబాటులో లేదు.",
        "जाँच का परिणाम उपलब्ध नहीं है।",
      );
  const diabetesContext = !intake
    ? ""
    : diabetes === "No diabetes"
      ? tr(
          "You reported no known diabetes. Your uploaded retinal image provides a baseline view of the blood vessels, macula, and optic disc.",
          "మీరు మధుమేహం లేదని పేర్కొన్నారు. మీరు అప్‌లోడ్ చేసిన రెటీనా చిత్రం రక్తనాళాలు మరియు ఆప్టిక్ డిస్క్ యొక్క ప్రాథమిక స్థితిని చూపుతుంది.",
          "आपने मधुमेह न होने की जानकारी दी है। अपलोड की गई रेटिना तस्वीर रक्त वाहिकाओं और ऑप्टिक डिस्क की आधारभूत स्थिति दिखाती है।",
        )
      : diabetes === "Unsure" || !diabetes
        ? tr(
            "Diabetes status is marked unsure. Retinal screening helps check blood vessels for early microvascular signs before vision changes appear.",
            "మధుమేహ స్థితి స్పష్టంగా లేదు. దృష్టి మార్పులు రాకముందే రెటీనా రక్తనాళాలను పరీక్షించడం ఉపయోగపడుతుంది.",
            "मधुमेह की स्थिति अनिश्चित है। दृष्टि में बदलाव आने से पहले ही रेटिना की रक्त वाहिकाओं की जाँच से शुरुआती बदलाव पता चल सकते हैं।",
          )
        : tr(
            `You reported ${diabetes} diabetes${duration ? ` (${duration})` : ""}. Over time, elevated blood sugar can weaken small retinal vessels, leading to microaneurysms, fluid leakage, or exudates even before noticeable symptoms.`,
            `మీరు ${diabetes} మధుమేహం${duration ? ` (${duration})` : ""} అని పేర్కొన్నారు. కాలక్రమేణా అధిక రక్త చక్కెర రెటీనా రక్తనాళాలను బలహీనపరచి మైక్రోఅన్యురిజమ్స్ లేదా ఎక్సుడేట్స్‌కు దారితీస్తుంది.`,
            `आपने ${diabetes} मधुमेह${duration ? ` (${duration})` : ""} की जानकारी दी है। समय के साथ बढ़ा हुआ ब्लड शुगर रेटिना की सूक्ष्म रक्त वाहिकाओं को प्रभावित कर सकता है।`,
          );
  const visionContext =
    vision === "Yes"
      ? tr(
          "Because you noticed vision changes, arrange an in-person dilated exam with an eye specialist promptly.",
          "మీరు దృష్టి మార్పులను గమనించినందున, త్వరలో కంటి వైద్యుని ప్రత్యక్ష పరీక్ష చేయించుకోండి.",
          "चूँकि आपने दृष्टि में बदलाव महसूस किया है, जल्द ही नेत्र विशेषज्ञ से प्रत्यक्ष जाँच कराएँ।",
        )
      : vision
        ? tr(
            "Early diabetic retinopathy often has no vision symptoms, so reviewing fundus photographs with a specialist is important.",
            "ప్రారంభ డయాబెటిక్ రెటినోపతికి తరచుగా లక్షణాలు ఉండవు, కాబట్టి వైద్యుల సమీక్ష ముఖ్యం.",
            "शुरुआती डायबिटिक रेटिनोपैथी में अक्सर लक्षण नहीं दिखते, इसलिए विशेषज्ञ से फोटो की समीक्षा आवश्यक है।",
          )
        : "";
  const severityExplanation = eye
    ? result
    : tr(
        "Severity is not graded yet in local preview. Clinical grading (No apparent DR, Mild/Moderate/Severe NPDR, or Proliferative DR) requires a connected screening service or specialist review of your uploaded eye images.",
        "లోకల్ ప్రివ్యూలో తీవ్రత గ్రేడ్ ఇంకా నిర్ధారించబడలేదు. డయాబెటిక్ రెటినోపతి తీవ్రతను (Mild, Moderate, Severe లేదా Proliferative) నిర్ధారించడానికి స్క్రీనింగ్ సేవ లేదా వైద్యుల సమీక్ష అవసరం.",
        "लोकल प्रीव्यू में गंभीरता का ग्रेड अभी तय नहीं हुआ है। डायबिटिक रेटिनोपैथी की गंभीरता (हल्का, मध्यम, गंभीर या प्रोलिफेरेटिव) जानने के लिए स्क्रीनिंग सेवा या डॉक्टर की समीक्षा आवश्यक है।",
      );
  const patientSpeech = [
    patientName ? `${patientName}.` : "",
    diabetesContext,
    visionContext,
    severityExplanation,
    tr(
      "RetinaX runs automated Image Quality Assessment with focus and illumination gating, adaptive CLAHE denoising enhancement, and recapture prompts for ungradable scans; segments the optic disc, vessels, microaneurysms, exudates, hemorrhages, and neovascularization; grades ICDR 0 to 4 severity targeting over 90% sensitivity and 85% specificity for referable DR Level 2+ on APTOS, IDRiD, and Messidor-2; and pairs Grad-CAM overlays for under 30-second clinician verification with calibrated confidence scores and a Simulink district-throughput model.",
      "రెటీనాఎక్స్ స్వయంచాలక చిత్ర నాణ్యత అంచనా, CLAHE డీనాయిసింగ్ మెరుగుదల, రక్తనాళాలు మరియు లేజన్ విభజన, APTOS/IDRiD/Messidor-2 పై >90% సున్నితత్వం మరియు >85% విశిష్టతతో ICDR 0-4 గ్రేడింగ్, Grad-CAM ఓవర్‌లేలు మరియు Simulink డిస్ట్రిక్ట్ త్రూపుట్ నమూనాను ఉపయోగిస్తుంది.",
      "RetinaX स्वचालित गुणवत्ता जाँच (फोकस/प्रकाश गेटिंग) और अनुकूली CLAHE/डीनॉइज़िंग सुधार, ऑप्टिक डिस्क व वाहिका/घाव विभाजन, APTOS/IDRiD/Messidor-2 पर >90% संवेदनशीलता व >85% विशिष्टता के साथ ICDR 0–4 गंभीरता वर्गीकरण, <30s Grad-CAM व्याख्या, कैलिब्रेटेड कॉन्फिडेंस और Simulink जिला-थ्रूपुट मॉडल का उपयोग करता है।",
    ),
  ]
    .filter(Boolean)
    .join(" ");
  const lessons = [
    tr(
      "Light enters through the cornea. The lens focuses it onto the retina at the back of the eye.",
      "కాంతి కార్నియా ద్వారా ప్రవేశిస్తుంది. లెన్స్ కాంతిని రెటీనాపై కేంద్రీకరిస్తుంది.",
      "प्रकाश कॉर्निया से अंदर आता है। लेंस इसे रेटिना पर केंद्रित करता है।",
    ),
    tr(
      "From front to back, the layers separate into the cornea, iris, lens and retina. The iris controls how much light enters.",
      "ముందు నుంచి వరుసగా కార్నియా, ఐరిస్, లెన్స్, రెటీనా ఉన్నాయి. ఐరిస్ కాంతిని నియంత్రిస్తుంది.",
      "आगे से पीछे कॉर्निया, आइरिस, लेंस और रेटिना हैं। आइरिस प्रकाश की मात्रा नियंत्रित करता है।",
    ),
    tr(
      "These branching vessels supply the retina. This illustration shows their general pattern.",
      "ఈ రక్తనాళాలు రెటీనాకు రక్తాన్ని అందిస్తాయి. ఇది మీ కంటి స్కాన్ కాదు.",
      "ये रक्त वाहिकाएं रेटिना को रक्त देती हैं। यह आपके नेत्र का स्कैन नहीं है।",
    ),
    lesion
      ? [name, text(lesion.label), text(lesion.explanation)].join(". ")
      : tr(
          "No segmented region is available to display.",
          "ప్రాంతం అందుబాటులో లేదు.",
          "चिह्नित क्षेत्र उपलब्ध नहीं है।",
        ),
    result,
  ];
  function jump(i: number) {
    voice.stop();
    say("");
    toggle(true);
    show("Explanation");
    set(i);
    run(false);
  }
  useEffect(() => {
    if (!play) return;
    const id = setTimeout(() => {
      if (step === 4) run(false);
      else set(step + 1);
    }, 6500);
    return () => clearTimeout(id);
  }, [step, play]);
  function highlight(i: number) {
    jump(3);
    select(i);
    const l = eye!.lesions[i];
    voice.speak([name, text(l.label), text(l.explanation)].join(". "));
  }
  function structureStatusNote(idx: number) {
    const spec = findingSpecs[idx];
    const detected = !!scanMeta.detectedInScan[spec.tag];
    if (studioMode === "educational") {
      return idx === 2
        ? "Educational View · Illustrative deep-red foci + enlarged 3D capillary bulge."
        : "Educational View · Illustrative locations shown for patient education.";
    }
    if (detected) {
      return spec.id === "vessels" || spec.id === "optic-disc"
        ? "Your Retina · Reconstructed and isolated from your uploaded retinal scan."
        : "Your Retina · Detected in your retinal analysis and isolated in 3D.";
    }
    return scanMeta.hasClinicalMasks
      ? "Not detected in this analysis."
      : "Not detected in this analysis (clinical lesion detection requires a connected grading service; switch to Educational View to explore typical locations).";
  }

  function setStageDirect(next: "full" | "expand" | "retina") {
    if (stageTimerRef.current !== null) {
      window.clearTimeout(stageTimerRef.current);
      stageTimerRef.current = null;
    }
    setEyeStage(next);
    if (next === "full") {
      setParticleMode(null);
      setActiveStructure("complete");
      say(
        tr(
          "Full 3D eye model. Click Expand eye to view individual ocular layers, or select any fundus image or retinal structure below.",
          "పూర్తి 3D కంటి నమూనా. కంటి పొరలను చూడటానికి విస్తరించండి లేదా రెటీనా చిత్రాలను ఎంచుకోండి.",
          "पूर्ण 3D नेत्र मॉडल। परतों को देखने के लिए आँख का विस्तार करें या नीचे कोई रेटिना संरचना चुनें।",
        ),
      );
    } else if (next === "expand") {
      setParticleMode(null);
      setActiveStructure("complete");
      say(
        tr(
          "Expanded eye view: cornea, iris, and crystalline lens separate forward to expose the neural retina, optic disc, and branching vessels at the back of the eye.",
          "విస్తరించిన కంటి దృశ్యం: కార్నియా, ఐరిస్, లెన్స్ ముందుకు జరిగి వెనుక ఉన్న రెటీనా మరియు రక్తనాళాలను చూపుతాయి.",
          "विस्तारित नेत्र दृश्य: कॉर्निया, आइरिस और लेंस आगे की ओर अलग होकर पीछे के रेटिना और रक्त वाहिकाओं को दिखाते हैं।",
        ),
      );
    }
  }

  function enterRetinaView() {
    if (eyeStage === "retina") return;
    if (stageTimerRef.current !== null) {
      window.clearTimeout(stageTimerRef.current);
      stageTimerRef.current = null;
    }
    if (eyeStage === "full") {
      setEyeStage("expand");
      stageTimerRef.current = window.setTimeout(() => {
        stageTimerRef.current = null;
        setEyeStage("retina");
      }, 520);
    } else {
      setEyeStage("retina");
    }
  }

  function focusFinding(idx: number, speakAfter = false) {
    const spec = findingSpecs[idx];
    setSelectedFinding(idx);
    if (showPatient) {
      enterRetinaView();
      setActiveStructure(spec.id);
      if (idx === 1) setParticleMode("vessel");
      else if (idx >= 2) setParticleMode("overlay");
    }
    const statusLine = showPatient ? ` ${structureStatusNote(idx)}` : "";
    const explanation = `${spec.label}: ${spec.summary}${statusLine}`;
    toggle(true);
    show("Explanation");
    say(explanation);
    if (speakAfter) {
      voice.speak(explanation, () => setActiveStructure("complete"));
    }
  }

  const activeSpec =
    activeStructure === "complete"
      ? null
      : (findingSpecs.find((f) => f.id === activeStructure) ?? null);

  const annotation = useMemo<PatientAnnotation | undefined>(() => {
    if (!showPatient) return undefined;
    if (eyeStage === "full") {
      return {
        title: "Full 3D Eye Model",
        subtitle:
          "Click Expand eye or select any fundus image or structure to inspect your retina",
      };
    }
    if (eyeStage === "expand") {
      return {
        title: "Expanded Eye Anatomy",
        subtitle:
          "Separating cornea, iris & lens forward to reveal the retina & vessels",
      };
    }
    if (activeStructure === "complete") {
      return {
        title: patientName
          ? `${patientName.split(/\s+/)[0]}’s retina`
          : "Complete retinal reconstruction",
        subtitle:
          particleMode === "clahe"
            ? "CLAHE contrast-enhanced view · Biological proportions preserved"
            : studioMode === "educational"
              ? "Educational View · Full retina before structure isolation"
              : "Your Retina · Reconstructed with original fundus colors",
      };
    }
    if (!activeSpec) return undefined;
    const detected = !!scanMeta.detectedInScan[activeSpec.tag];
    let subtitle: string;
    if (studioMode === "educational") {
      subtitle =
        activeSpec.id === "microaneurysms"
          ? "Educational View · Deep-red clusters + enlarged capillary bulge"
          : `Educational View · Illustrative ${activeSpec.label.toLowerCase()} geometry`;
    } else if (detected) {
      subtitle =
        activeSpec.id === "vessels"
          ? "Your Retina · Branching vessels in black on silver background"
          : activeSpec.id === "optic-disc"
            ? "Your Retina · Yellowish-white nerve head & optic nerve exit"
            : "Your Retina · Detected lesion region expanded";
    } else {
      subtitle = scanMeta.hasClinicalMasks
        ? "Not detected in this analysis."
        : "Not detected in this analysis · Switch to Educational View to inspect.";
    }
    return { title: activeSpec.label, subtitle };
  }, [
    showPatient,
    eyeStage,
    activeStructure,
    activeSpec,
    patientName,
    particleMode,
    studioMode,
    scanMeta,
  ]);

  function ask(q: string) {
    if (!q.trim()) return;
    type("");
    if (showPatient && /expand.*eye|open.*eye|eye.*layer/i.test(q)) {
      setStageDirect("expand");
      toggle(true);
      show("Explanation");
      voice.speak(
        tr(
          "Expanding eye layers to reveal the retina and branching blood vessels.",
          "రెటీనా మరియు రక్తనాళాలను చూపించడానికి కంటి పొరలను విస్తరిస్తోంది.",
          "रेटिना और रक्त वाहिकाओं को दिखाने के लिए आँख की परतों का विस्तार कर रहे हैं।",
        ),
      );
      return;
    }
    if (showPatient && /full\s*eye|close\s*eye/i.test(q)) {
      setStageDirect("full");
      toggle(true);
      show("Explanation");
      voice.speak(
        tr(
          "Returning to the full 3D eye particle model.",
          "పూర్తి 3D కంటి నమూనాకు తిరిగి వస్తోంది.",
          "पूर्ण 3D नेत्र मॉडल पर लौट रहे हैं।",
        ),
      );
      return;
    }
    if (/complete\s*retina|full\s*retina|reset\s*view|show\s*all/i.test(q)) {
      if (showPatient) enterRetinaView();
      setActiveStructure("complete");
      setParticleMode("original");
      const a = tr(
        "Returning to your complete reconstructed retina in original biological colors.",
        "అసలు రంగులతో పూర్తి రెటీనా చిత్రానికి తిరిగి వస్తోంది.",
        "मूल जैविक रंगों में पूर्ण रेटिना मॉडल पर लौट रहे हैं।",
      );
      toggle(true);
      show("Explanation");
      say(a);
      voice.speak(a);
      return;
    }
    const i =
      eye?.lesions.findIndex((l) =>
        Object.values(l.label).some(
          (s) => s && q.toLowerCase().includes(s.toLowerCase()),
        ),
      ) ?? -1;
    if (i >= 0) {
      highlight(i);
      return;
    }
    let n = 4,
      a = "";
    if (/optic\s*disc|nerve\s*head|blind\s*spot/i.test(q)) {
      focusFinding(0, true);
      return;
    } else if (
      showPatient &&
      /vessel|arter|vein|vascular|circulation|రక్తనాళ|वाहिका/i.test(q)
    ) {
      focusFinding(1, true);
      return;
    } else if (/microaneurysm|bulge|capillar/i.test(q)) {
      focusFinding(2, true);
      return;
    } else if (/exudate|yellow\s*spot|lipid|gold/i.test(q)) {
      focusFinding(3, true);
      return;
    } else if (/hemorrhage|bleed|maroon|blood\s*spot/i.test(q)) {
      focusFinding(4, true);
      return;
    } else if (/neovascular|new\s*vessel|proliferative/i.test(q)) {
      focusFinding(5, true);
      return;
    } else if (/lesion|highlight|region|mask|ప్రాంత|మచ్చ|क्षेत्र|निशान/i.test(q))
      n = 3;
    else if (/clahe|quality|illumination|denois|recapture|focus/i.test(q)) {
      a = tr(
        "Automated fundus Image Quality Assessment gates focus and illumination, applies adaptive CLAHE and denoising to reveal fine vessels and exudates, and prompts recapture if a scan is ungradable.",
        "ఆటోమేటెడ్ ఫండస్ నాణ్యత అంచనా ఫోకస్ మరియు కాంతిని తనిఖీ చేసి, అడాప్టివ్ CLAHE మరియు డీనాయిసింగ్ ద్వారా నాళాలు, గాయాలను స్పష్టంగా చూపుతుంది మరియు నాణ్యత తక్కువగా ఉంటే మళ్లీ స్కాన్ చేయాలని సూచిస్తుంది.",
        "स्वचालित फंडस गुणवत्ता मूल्यांकन फोकस और प्रकाश की जाँच करता है, सूक्ष्म वाहिकाओं और एक्सयूडेट्स को स्पष्ट करने के लिए अनुकूली CLAHE व डीनॉइज़िंग लागू करता है, और खराब गुणवत्ता पर रीकैप्चर का संकेत देता है।",
      );
      toggle(true);
      show("Explanation");
      say(a);
      voice.speak(a);
      return;
    } else if (
      /icdr|sensitivity|specificity|aptos|idrid|messidor|referable|grad-cam|gradcam|simulink|throughput|calibrated/i.test(
        q,
      )
    ) {
      a = tr(
        "The ICDR 0–4 severity classifier is benchmarked for >90% sensitivity and >85% specificity for referable DR (Level 2+) on APTOS, IDRiD, and Messidor-2, supported by Grad-CAM explainability overlays (<30s clinician verification), calibrated confidence scores, and a Simulink district-throughput model.",
        "ICDR 0–4 తీవ్రత వర్గీకరణ APTOS, IDRiD, Messidor-2 పై రిఫరబుల్ DR (స్థాయి 2+) కోసం >90% సున్నితత్వం మరియు >85% విశిష్టతను లక్ష్యంగా చేసుకుంటుంది; <30 సెకన్ల Grad-CAM సమీక్ష, కాలిబ్రేటెడ్ కాన్ఫిడెన్స్ మరియు Simulink జిల్లా త్రూపుట్ నమూనా దీనికి తోడుగా ఉంటాయి.",
        "ICDR 0–4 गंभीरता वर्गीकरण APTOS, IDRiD और Messidor-2 पर रेफरेबल DR (स्तर 2+) के लिए >90% संवेदनशीलता और >85% विशिष्टता प्राप्त करता है, जिसे <30s चिकित्सक सत्यापन हेतु Grad-CAM ओवरले, कैलिब्रेटेड कॉन्फिडेंस और Simulink जिला-थ्रूपुट मॉडल का समर्थन प्राप्त है।",
      );
      toggle(true);
      show("Explanation");
      say(a);
      voice.speak(a);
      return;
    } else if (
      /diabetes|severity|condition|patient|upload|my eye|ಮధుమేహ|మధుమేహం|తీవ్రత|मधुमेह|गंभीरता|स्थिति/i.test(
        q,
      ) &&
      hasPatient
    ) {
      setAnatomyMode(false);
      toggle(true);
      show("Explanation");
      say(patientSpeech);
      voice.speak(patientSpeech);
      return;
    } else if (
      /what is diabetic|retinopathy mean|రెటినోపతి అంటే|रेटिनोपैथी क्या/i.test(
        q,
      )
    ) {
      n = 2;
      a = tr(
        "Diabetic retinopathy is damage to retinal blood vessels from diabetes. A screening alone cannot confirm a diagnosis.",
        "మధుమేహం వల్ల రెటీనా రక్తనాళాలు దెబ్బతినడాన్ని డయాబెటిక్ రెటినోపతి అంటారు.",
        "मधुमेह से रेटिना की रक्त वाहिकाओं को होने वाली क्षति को डायबिटिक रेटिनोपैथी कहते हैं।",
      );
    } else if (/review|specialist|నిపుణ|వైద్య|विशेषज्ञ|डॉक्टर/i.test(q))
      a =
        tr(
          "An eye specialist can check the screening estimate and discuss next steps. ",
          "కంటి వైద్యులు ఫలితాన్ని పరిశీలించగలరు. ",
          "नेत्र विशेषज्ञ परिणाम जाँच सकते हैं। ",
        ) + result;
    else if (/cornea|iris|lens|లెన్స్|लेंस/i.test(q)) n = 1;
    else if (/vessel|రక్తనాళ|वाहिका/i.test(q)) n = 2;
    else if (
      !/result|detect|severity|finding|grade|screen|ఫలిత|గుర్తి|నివేదిక|परिणाम|जाँच|पता|रिपोर्ट/i.test(
        q,
      )
    ) {
      n = step;
      a = tr(
        "Ask about the eye, retinal vessels, a highlighted region or the screening result.",
        "కంటి నిర్మాణం, రక్తనాళాలు లేదా పరీక్ష ఫలితం గురించి అడగండి.",
        "आँख, रक्त वाहिकाओं या जाँच के परिणाम के बारे में पूछें।",
      );
    }
    jump(n);
    say(a);
    voice.speak(a || lessons[n]);
  }
  const listen = () => {
    run(false);
    toggle(true);
    show("Explanation");
    voice.listen(ask);
  };
  function picture(
    url: string | undefined,
    label: string,
    mode?: "original" | "clahe" | "vessel" | "overlay",
  ) {
    if (!url) return null;
    const isActive3d = mode != null && particleMode === mode;
    return (
      <div
        key={label}
        className={"studio-pic-card" + (isActive3d ? " active-3d" : "")}
      >
        <button
          type="button"
          aria-pressed={mode ? isActive3d : undefined}
          onClick={() => {
            if (mode) {
              if (eyeStage === "retina" && particleMode === mode) {
                setStageDirect("full");
              } else {
                enterRetinaView();
                setParticleMode(mode);
                if (mode === "original" || mode === "clahe") {
                  setActiveStructure("complete");
                  say(
                    mode === "clahe"
                      ? "3D Retina (CLAHE enhanced): Adapts local contrast across your uploaded fundus photo to sharpen tiny capillaries, exudates, and optic disc boundaries."
                      : "3D Retina (Original photo): Reconstructs your uploaded eye photo in thousands of biologically colored particles curving from flat image to retinal bowl.",
                  );
                } else if (mode === "vessel") {
                  setSelectedFinding(1);
                  setActiveStructure("vessels");
                  say(`${findingSpecs[1].label}: ${findingSpecs[1].summary}`);
                } else if (mode === "overlay") {
                  const targetIdx = selectedFinding >= 2 ? selectedFinding : 3;
                  setSelectedFinding(targetIdx);
                  setActiveStructure(findingSpecs[targetIdx].id);
                  say(
                    `${findingSpecs[targetIdx].label}: ${findingSpecs[targetIdx].summary} ${structureStatusNote(targetIdx)}`,
                  );
                }
              }
            } else {
              expand(url);
              dialog.current?.showModal();
            }
          }}
        >
          <img src={url} alt="" />
          <span>{label}</span>
        </button>
        <button
          type="button"
          className="studio-pic-zoom"
          aria-label={`Expand ${label}`}
          title={`Expand ${label}`}
          onClick={() => {
            expand(url);
            dialog.current?.showModal();
          }}
        >
          ↗
        </button>
      </div>
    );
  }
  const findingsBlock = (
    <div className="studio-findings">
      <div className="studio-findings-head">
        <strong>
          {tr(
            "Retinal segmentation & lesion layers",
            "రెటీనా విభజన & లేజన్ పొరలు",
            "रेटिना विभाजन व घाव परतें",
          )}
        </strong>
        {showPatient && (
          <div
            className="studio-mode-switch"
            role="group"
            aria-label="Visualization mode"
          >
            <button
              type="button"
              aria-pressed={studioMode === "your-retina"}
              onClick={() => {
                setStudioMode("your-retina");
                enterRetinaView();
              }}
            >
              Your Retina
            </button>
            <button
              type="button"
              aria-pressed={studioMode === "educational"}
              onClick={() => {
                setStudioMode("educational");
                enterRetinaView();
              }}
            >
              Educational View
            </button>
          </div>
        )}
      </div>
      {findingSpecs.map((f, i) => (
        <div className="studio-finding-row" key={f.label}>
          <button
            type="button"
            className="studio-finding-switch"
            role="switch"
            aria-checked={layerEnabled[i]}
            aria-label={f.label}
            onClick={() => {
              setLayerEnabled((prev) =>
                prev.map((v, idx) => (idx === i ? !v : v)),
              );
              if (showPatient) {
                enterRetinaView();
                setSelectedFinding(i);
                setActiveStructure(f.id);
                if (i >= 2) setParticleMode("overlay");
              }
            }}
          >
            <span />
          </button>
          <button
            type="button"
            className="studio-finding-pick"
            aria-pressed={
              showPatient
                ? activeStructure === f.id
                : selectedFinding === i
            }
            onClick={() => focusFinding(i, false)}
          >
            <svg viewBox="0 0 38 24" style={{ color: f.color }}>
              <path
                d={f.path}
                stroke="currentColor"
                fill="none"
                strokeWidth="1.9"
              />
            </svg>
            <span>{f.label}</span>
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
      ))}
      <div className="studio-finding-detail">
        <b>
          {findingSpecs[selectedFinding].label} ·{" "}
          {findingSpecs[selectedFinding].severity}
        </b>
        {showPatient && (
          <small className="studio-status-note">
            {structureStatusNote(selectedFinding)}
          </small>
        )}
        <p>{findingSpecs[selectedFinding].summary}</p>
        {showPatient && activeStructure !== "complete" && (
          <button
            type="button"
            className="studio-complete-btn"
            onClick={() => {
              setActiveStructure("complete");
              setParticleMode(null);
            }}
          >
            Return to complete retina
          </button>
        )}
      </div>
    </div>
  );
  const note = (
    {
      pending: "Processing screening…",
      processing: "Processing screening…",
      failed: "Analysis failed.",
      error: "Screening unavailable.",
      ungradable:
        "Ungradable image. Return for recapture or specialist referral.",
    } as Record<string, string>
  )[status];
  const regions = eye?.lesions.map((l, i) => (
    <button
      className="block"
      key={i}
      aria-pressed={region === i}
      onClick={() => highlight(i)}
    >
      {text(l.label)}
    </button>
  ));
  return (
    <main className="vchat relative overflow-hidden">
      <ParticleRetina
        step={showPatient ? (eyeStage === "expand" ? 1 : 0) : step}
        mask={lesion?.mask}
        patientImage={particleImage}
        patientMasks={patientMasks}
        studioMode={studioMode}
        activeStructure={activeStructure}
        annotation={annotation}
        onPatientReady={setScanMeta}
      />
      <div className="studio-top">
        <Brand />
        <div className="studio-language">
          {menu}
          <select
            aria-label="Voice language"
            value={lang}
            onChange={(e) => {
              language(e.target.value as typeof lang);
              say("");
            }}
          >
            <option value="en">English</option>
            <option value="te">తెలుగు</option>
            <option value="hi">हिन्दी</option>
          </select>
        </div>
      </div>
      {orb && (
        <VoiceOrb
          state={voice.state}
          motion={!reduced}
          meter={voice.meter}
          onClick={listen}
        />
      )}
      {panel && (
        <aside>
          <div className="scroll">
            {note && (
              <p role="status">
                {note}{" "}
                {status === "error" && (
                  <button onClick={() => location.reload()}>Retry</button>
                )}{" "}
                {status === "ungradable" && (
                  <a href={capture || "/"}>
                    {capture ? "Return to screening" : "Return home"} →
                  </a>
                )}
              </p>
            )}
            {(eyes || hasUploaded) && tab !== "History" && (
              <div className="row">
                {(["left", "right"] as const).map((x) => (
                  <button
                    key={x}
                    disabled={!hasEye(x)}
                    aria-pressed={current === x}
                    onClick={() => {
                      choose(x);
                      select(0);
                      if (!showPatient) jump(step);
                      show(tab);
                    }}
                  >
                    {x === "left" ? "Left" : "Right"} eye
                  </button>
                ))}
              </div>
            )}
            {tab === "Explanation" ? (
              showPatient ? (
                <>
                  <div className="row controls">
                    <button
                      onClick={() => {
                        run(false);
                        if (voice.state === "Speaking") voice.stop();
                        else voice.speak(msg || patientSpeech);
                      }}
                    >
                      <Volume2 />{" "}
                      {voice.state === "Speaking" ? "Stop" : "Read aloud"}
                    </button>
                    <button
                      className="guide-switch"
                      onClick={() => {
                        voice.stop();
                        say("");
                        setAnatomyMode(true);
                      }}
                    >
                      {tr("Anatomy steps", "అనాటమీ దశలు", "शरीर रचना")}
                    </button>
                  </div>
                  <h2>
                    {patientName
                      ? tr(
                          `${patientName.split(/\s+/)[0]}’s eye overview`,
                          `${patientName.split(/\s+/)[0]} కంటి వివరాలు`,
                          `${patientName.split(/\s+/)[0]} की आँख का विवरण`,
                        )
                      : tr(
                          "Patient eye overview",
                          "రోగి కంటి వివరాలు",
                          "रोगी की आँख का विवरण",
                        )}
                  </h2>
                  <small>
                    {eye
                      ? tr(
                          `${name} · Screening summary`,
                          `${name} · స్క్రీనింగ్ సారాంశం`,
                          `${name} · स्क्रीनिंग सारांश`,
                        )
                      : tr(
                          "Uploaded eye photos · Local screening overview",
                          "అప్‌లోడ్ చేసిన కంటి చిత్రాలు · లోకల్ సమీక్ష",
                          "अपलोड की गई आँख की तस्वीरें · लोकल समीक्षा",
                        )}
                  </small>
                  {(activeOriginal || eye) && (
                    <>
                      <div
                        className="studio-stage-switch"
                        role="group"
                        aria-label="3D Eye stage"
                      >
                        <button
                          type="button"
                          aria-pressed={eyeStage === "full"}
                          onClick={() => setStageDirect("full")}
                        >
                          Full eye
                        </button>
                        <button
                          type="button"
                          aria-pressed={eyeStage === "expand"}
                          onClick={() => setStageDirect("expand")}
                        >
                          Expand eye
                        </button>
                        <button
                          type="button"
                          aria-pressed={eyeStage === "retina"}
                          onClick={() => {
                            enterRetinaView();
                            if (!particleMode) setParticleMode("original");
                            say(
                              tr(
                                "Expanding the eye to reconstruct your retina in 3D particles with original biological colors.",
                                "మీ కంటి రెటీనాను అసలు రంగులతో 3D కణాలుగా చూపడానికి కన్ను విస్తరించబడుతోంది.",
                                "मूल रंगों के साथ 3D कणों में आपका रेटिना दिखाने के लिए आँख का विस्तार हो रहा है।",
                              ),
                            );
                          }}
                        >
                          Retina 3D
                        </button>
                      </div>
                      <div className="pictures studio-patient-pics">
                        {picture(
                          activeOriginal,
                          tr(
                            `Original (${current === "left" ? "OS" : "OD"})`,
                            `అసలు (${current === "left" ? "OS" : "OD"})`,
                            `मूल (${current === "left" ? "OS" : "OD"})`,
                          ),
                          "original",
                        )}
                        {picture(
                          enhancedImage,
                          tr("CLAHE enhanced", "CLAHE మెరుగుదల", "CLAHE सुधार"),
                          "clahe",
                        )}
                        {picture(
                          vesselImage,
                          tr(
                            "Vessel segmentation",
                            "రక్తనాళ విభజన",
                            "वाहिका विभाजन",
                          ),
                          "vessel",
                        )}
                        {picture(
                          overlayImage,
                          tr(
                            "Lesion overlay",
                            "లేజన్ ఓవర్‌లే",
                            "घाव ओवरले",
                          ),
                          "overlay",
                        )}
                      </div>
                      <div className="studio-3d-banner">
                        <span>
                          {eyeStage === "full"
                            ? "3D particles · Full eye"
                            : eyeStage === "expand"
                              ? "3D particles · Expanding eye"
                              : activeStructure !== "complete" && activeSpec
                                ? `3D Focus · ${activeSpec.label}`
                                : particleMode === "clahe"
                                  ? "3D particles · CLAHE enhanced"
                                  : "3D particles · Complete retina"}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (eyeStage !== "retina") {
                              enterRetinaView();
                              if (!particleMode) setParticleMode("original");
                            } else {
                              setActiveStructure("complete");
                              setParticleMode("original");
                            }
                          }}
                        >
                          {eyeStage === "retina"
                            ? "Complete retina"
                            : "Open Retina 3D"}
                        </button>
                      </div>
                    </>
                  )}
                  {navigate && (
                    <div className="studio-nav-actions">
                      <button
                        type="button"
                        onClick={() => navigate("/report")}
                      >
                        <FileText aria-hidden="true" />
                        {tr("Review report", "నివేదిక సమీక్ష", "रिपोर्ट देखें")}
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate("/analysis")}
                      >
                        <ChartNoAxesColumn aria-hidden="true" />
                        {tr("Analysis", "విశ్లేషణ", "विश्लेषण")}
                      </button>
                    </div>
                  )}
                  {findingsBlock}
                  <div className="studio-icdr-strip" aria-label="ICDR 0 to 4 scale">
                    {icdrLevels.map(({ grade, label }) => (
                      <span
                        key={grade}
                        className={
                          eye &&
                          eye.classification.en
                            .toLowerCase()
                            .includes(label.toLowerCase())
                            ? "active"
                            : ""
                        }
                      >
                        <b>{grade}</b>
                        {label}
                      </span>
                    ))}
                  </div>
                  <div className="studio-benchmarks">
                    <span>
                      <strong>&gt;90%</strong> Sensitivity
                    </span>
                    <span>
                      <strong>&gt;85%</strong> Specificity
                    </span>
                    <span>
                      <strong>&lt;30s</strong> Grad-CAM review
                    </span>
                  </div>
                  <div className="patient-meta">
                    {intake && (
                      <>
                        <div>
                          <span>
                            {tr("Diabetes", "మధుమేహం", "मधुमेह")}
                          </span>
                          <strong>
                            {diabetes || "—"}
                            {duration && diabetes !== "No diabetes"
                              ? ` · ${duration}`
                              : ""}
                          </strong>
                        </div>
                        <div>
                          <span>
                            {tr("Vision changes", "దృష్టి మార్పులు", "दृष्टि बदलाव")}
                          </span>
                          <strong>{vision || "—"}</strong>
                        </div>
                        {previous && (
                          <div>
                            <span>
                              {tr("Last screening", "గత పరీక్ష", "पिछली जाँच")}
                            </span>
                            <strong>{previous}</strong>
                          </div>
                        )}
                      </>
                    )}
                    <div>
                      <span>
                        {tr("ICDR 0–4 severity", "ICDR 0–4 తీవ్రత", "ICDR 0–4 गंभीरता")}
                      </span>
                      <strong>
                        {eye
                          ? text(eye.classification)
                          : tr(
                              "Not graded yet (Local preview)",
                              "ఇంకా గ్రేడ్ చేయబడలేదు (లోకల్ ప్రివ్యూ)",
                              "अभी ग्रेड नहीं हुआ (लोकल प्रीव्यू)",
                            )}
                      </strong>
                    </div>
                    {eye?.calibratedConfidence != null && (
                      <div>
                        <span>{tr("Calibrated confidence", "విశ్వసనీయత", "कैलिब्रेटेड विश्वास")}</span>
                        <strong>
                          {(eye.calibratedConfidence * 100).toFixed(1)}%
                        </strong>
                      </div>
                    )}
                    {conditions && (
                      <div>
                        <span>{tr("Notes", "గమనికలు", "टिप्पणी")}</span>
                        <strong>{conditions}</strong>
                      </div>
                    )}
                  </div>
                  <div className="studio-pipeline" aria-live="polite">
                    {msg ? (
                      <p>{msg}</p>
                    ) : (
                      <>
                        <p>{[diabetesContext, visionContext].filter(Boolean).join(" ") || severityExplanation}</p>
                        <div>
                          <strong>
                            {tr(
                              "1. Automated Quality & CLAHE Enhancement",
                              "1. స్వయంచాలక నాణ్యత & CLAHE",
                              "1. स्वचालित गुणवत्ता व CLAHE सुधार",
                            )}
                          </strong>
                          <p>
                            {tr(
                              "Focus and illumination gating checks scan clarity and prompts recapture when needed, while adaptive CLAHE and denoising sharpen retinal capillaries and lesions.",
                              "ఫోకస్ మరియు కాంతి గేటింగ్ స్పష్టతను తనిఖీ చేసి అవసరమైతే మళ్లీ స్కాన్ చేయమని సూచిస్తుంది; అడాప్టివ్ CLAHE నాళాలు మరియు గాయాలను మెరుగుపరుస్తుంది.",
                              "फोकस और प्रकाश गेटिंग स्पष्टता की जाँच करता है और आवश्यकता पड़ने पर रीकैप्चर का संकेत देता है, जबकि अनुकूली CLAHE व डीनॉइज़िंग सूक्ष्म वाहिकाओं और घावों को उभारता है।",
                            )}
                          </p>
                        </div>
                        <div>
                          <strong>
                            {tr(
                              "2. Retinal Segmentation & Lesion Detector",
                              "2. రెటీనా విభజన & లేజన్ డిటెక్టర్",
                              "2. रेटिना विभाजन व घाव पहचान",
                            )}
                          </strong>
                          <p>
                            {tr(
                              "Segments optic disc and vessels, and detects microaneurysms, exudates, hemorrhages, and neovascularization.",
                              "ఆప్టిక్ డిస్క్, రక్తనాళాలు, మైక్రోఅన్యురిజమ్స్, ఎక్సుడేట్స్, రక్తస్రావాలు మరియు నియోవాస్కులరైజేషన్‌ను గుర్తిస్తుంది.",
                              "ऑप्टिक डिस्क और रक्त वाहिकाओं को अलग करता है, तथा माइक्रोएन्यूरिज़्म, एक्सयूडेट्स, रक्तस्राव और नव-वाहिका निर्माण की पहचान करता है।",
                            )}
                          </p>
                        </div>
                        <div>
                          <strong>
                            {tr(
                              "3. ICDR 0–4 Classifier (Referable DR Level 2+)",
                              "3. ICDR 0–4 తీవ్రత వర్గీకరణ",
                              "3. ICDR 0–4 गंभीरता वर्गीकरण",
                            )}
                          </strong>
                          <p>
                            {tr(
                              "Targets >90% sensitivity and >85% specificity for referable DR (Level 2+) across APTOS, IDRiD, and Messidor-2.",
                              "APTOS, IDRiD మరియు Messidor-2 డేటాసెట్‌లపై రిఫరబుల్ DR (స్థాయి 2+) కోసం >90% సున్నితత్వం మరియు >85% విశిష్టతను సాధిస్తుంది.",
                              "APTOS, IDRiD और Messidor-2 बेंचमार्क पर रेफरेबल DR (स्तर 2+) के लिए >90% संवेदनशीलता और >85% विशिष्टता प्राप्त करता है।",
                            )}
                          </p>
                        </div>
                        <div>
                          <strong>
                            {tr(
                              "4. Grad-CAM, Calibration & District Throughput",
                              "4. Grad-CAM & డిస్ట్రిక్ట్ త్రూపుట్",
                              "4. Grad-CAM व जिला थ्रूपुट",
                            )}
                          </strong>
                          <p>
                            {tr(
                              "Grad-CAM overlays enable <30s clinician verification alongside calibrated confidence scores and a Simulink district-throughput model.",
                              "Grad-CAM ఓవర్‌లేలు <30 సెకన్లలో వైద్యుల నిర్ధారణకు, కాలిబ్రేటెడ్ విశ్వసనీయత మరియు Simulink జిల్లా త్రూపుట్ నమూనాకు తోడ్పడతాయి.",
                              "Grad-CAM ओवरले <30s चिकित्सक सत्यापन, कैलिब्रेटेड कॉन्फिडेंस स्कोर और Simulink जिला-थ्रूपुट मॉडल के साथ काम करते हैं।",
                            )}
                          </p>
                        </div>
                      </>
                    )}
                  </div>
                  {eye && regions}
                </>
              ) : (
                <>
                  <div className="row controls">
                    <button
                      aria-label="Previous step"
                      disabled={!step}
                      onClick={() => jump(step - 1)}
                    >
                      <ChevronLeft />
                    </button>
                    Step {step + 1} of 5
                    <button
                      aria-label="Next step"
                      disabled={step === 4}
                      onClick={() => jump(step + 1)}
                    >
                      <ChevronRight />
                    </button>
                    <button
                      aria-label={play ? "Pause" : "Play"}
                      onClick={() => {
                        voice.stop();
                        say("");
                        if (!play && step === 4) set(0);
                        run(!play);
                      }}
                    >
                      {play ? <Pause /> : <Play />}
                    </button>
                    <button
                      onClick={() => {
                        run(false);
                        if (voice.state === "Speaking") voice.stop();
                        else voice.speak(msg || lessons[step]);
                      }}
                    >
                      <Volume2 />{" "}
                      {voice.state === "Speaking" ? "Stop" : "Read aloud"}
                    </button>
                  </div>
                  {hasPatient && (
                    <button
                      className="guide-switch"
                      onClick={() => {
                        voice.stop();
                        say("");
                        setAnatomyMode(false);
                      }}
                    >
                      ← {tr("Back to patient overview", "రోగి వివరాలకు తిరిగి", "रोगी विवरण पर वापस")}
                    </button>
                  )}
                  <motion.div
                    key={step}
                    initial={{ opacity: reduced ? 1 : 0 }}
                    animate={{ opacity: 1 }}
                  >
                    <h2>{headings[step]}</h2>
                    <small>Illustrative anatomy · Not a patient scan</small>
                    <p aria-live="polite">{msg || lessons[step]}</p>
                    {step === 3 && (
                      <>
                        <div className="pictures">
                          {picture(eye?.original, "Original")}
                          {picture(
                            lesion?.overlay || eye?.overlay,
                            "Segmentation",
                          )}
                        </div>
                        {regions}
                      </>
                    )}
                    {step === 4 && eye && (
                      <>
                        {eye.calibratedConfidence != null && (
                          <p>
                            Calibrated confidence ·{" "}
                            {(eye.calibratedConfidence * 100).toFixed(1)}%
                          </p>
                        )}
                        <small>
                          Screening estimate only. Confirm with an eye specialist.
                        </small>
                      </>
                    )}
                  </motion.div>
                  {navigate && (
                    <div className="studio-nav-actions">
                      <button
                        type="button"
                        onClick={() => navigate("/report")}
                      >
                        <FileText aria-hidden="true" />
                        Review report
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate("/analysis")}
                      >
                        <ChartNoAxesColumn aria-hidden="true" />
                        Analysis
                      </button>
                    </div>
                  )}
                  {findingsBlock}
                </>
              )
            ) : tab === "Images" ? (
              <>
                <h2>Retinal images</h2>
                <div className="pictures">
                  {eye
                    ? (
                        <>
                          {picture(eye.original, labels.original, "original")}
                          {picture(eye.enhanced, labels.enhanced, "clahe")}
                          {picture(eye.vesselMask, labels.overlay, "vessel")}
                          {picture(eye.overlay || eye.gradcam, labels.gradcam, "overlay")}
                        </>
                      )
                    : hasUploaded
                      ? (
                          <>
                            {picture(activeOriginal, `Original (${current === "left" ? "OS" : "OD"})`, "original")}
                            {picture(enhancedImage, "CLAHE Enhanced", "clahe")}
                            {picture(vesselImage, "Vessel segmentation", "vessel")}
                            {picture(overlayImage, "Lesion overlay", "overlay")}
                            {right && left && picture(current === "right" ? left : right, current === "right" ? "Left eye (OS)" : "Right eye (OD)")}
                          </>
                        )
                      : "No analyzed images available."}
                </div>
                {regions}
              </>
            ) : (
              <>
                <h2>History</h2>
                {reports.length
                  ? reports.map((r) => (
                      <a className="block my-4" key={r.report} href={r.report}>
                        {r.date} · {r.verified || "View report"} ↗
                      </a>
                    ))
                  : "No screening history available."}
              </>
            )}
            {eye && session?.report && (
              <a className="row" href={session.report}>
                View Full Retinal Analysis ↗
              </a>
            )}
          </div>
          <div className="row tabs">
            {["Explanation", "Images", "History"].map((x) => (
              <button
                key={x}
                aria-pressed={tab === x}
                onClick={() => {
                  voice.stop();
                  run(false);
                  show(x);
                }}
              >
                {x}
              </button>
            ))}
            <button onClick={() => toggle(false)} aria-label="Hide explanation">
              <X />
            </button>
          </div>
        </aside>
      )}
      <button
        className="corner left-4"
        aria-label="Toggle assistant"
        onClick={() => voiceVisible(!orb)}
      >
        <AudioLines />
      </button>
      <button
        className="corner right-4"
        aria-label="Toggle guide"
        onClick={() => toggle(!panel)}
      >
        <BookOpen />
      </button>
      <form
        className="vc-compose"
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
      >
        <button
          type="button"
          aria-label="Attach through screening"
          onClick={() => {
            if (capture) location.assign(capture);
            else start();
          }}
        >
          <Paperclip />
        </button>
        <textarea
          rows={1}
          aria-label="Question"
          placeholder="Ask about your retinal findings..."
          value={input}
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              ask(input);
            }
          }}
        />
        <button type="button" aria-label="Voice input" onClick={listen}>
          <Mic />
        </button>
        <button className="vc-send" aria-label="Send">
          <Send />
        </button>
      </form>
      <dialog ref={dialog}>
        <button
          className="float-right"
          aria-label="Close"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
        {big && <img src={big} alt="Expanded retinal image" />}
      </dialog>
    </main>
  );
}
