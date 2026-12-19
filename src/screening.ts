import { useEffect, useState, useRef } from "react";
import { z } from "zod";
const url = z
  .string()
  .refine(
    (s) =>
      s.startsWith("/") &&
      new URL(s, location.origin).origin === location.origin,
  );
const localized = z.object({
  en: z.string().min(1),
  hi: z.string().optional(),
  te: z.string().optional(),
});
const eye = z.object({
  classification: localized,
  calibratedConfidence: z.number().min(0).max(1).optional(),
  recommendation: localized.optional(),
  original: url,
  enhanced: url.optional(),
  vesselMask: url.optional(),
  opticDiscMask: url.optional(),
  qualityScore: z.number().min(0).max(1).optional(),
  overlay: url.optional(),
  gradcam: url.optional(),
  lesions: z
    .array(
      z.object({
        label: localized,
        explanation: localized,
        mask: url,
        overlay: url,
      }),
    )
    .default([]),
});
const schema = z.object({
  id: z.string(),
  status: z.enum(["pending", "processing", "complete", "failed", "ungradable"]),
  eyes: z.object({ left: eye.optional(), right: eye.optional() }).optional(),
  report: url.optional(),
});
const history = z.array(
  z.object({ date: z.string(), verified: z.string().optional(), report: url }),
);
export function useScreening() {
  const [session, set] = useState<z.infer<typeof schema>>(),
    [reports, list] = useState<z.infer<typeof history>>([]),
    [error, fail] = useState(false);
  const id = new URLSearchParams(location.search).get("session");
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    let timer: number;
    async function get(path: string) {
      const res = await fetch("/api/screenings/" + path, {
        signal: controller.signal,
        cache: "no-store",
        redirect: "error",
      });
      if (!res.ok) throw Error();
      return res.json();
    }
    async function sync() {
      try {
        if (!/^[a-zA-Z0-9_-]+$/.test(id!)) throw Error();
        const data = schema.parse(await get(id!));
        if (controller.signal.aborted) return;
        if (
          data.id !== id ||
          (data.status === "complete" && !(data.eyes?.left || data.eyes?.right))
        )
          throw Error();
        set(data);
        if (data.status === "processing" || data.status === "pending")
          timer = window.setTimeout(sync, 4000);
      } catch {
        if (!controller.signal.aborted) fail(true);
      }
    }
    sync();
    get("history")
      .then((r) => list(history.parse(r)))
      .catch(() => list([]));
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [id]);
  return {
    session,
    reports,
    status: error ? "error" : session?.status || (id ? "pending" : "education"),
  };
}
type Recognizer = {
  lang: string;
  start(): void;
  abort(): void;
  onresult: (e: {
    results: ArrayLike<ArrayLike<{ transcript: string }>>;
  }) => void;
  onend: () => void;
  onerror: () => void;
};
export function useVoice(language: string, notify: (msg: string) => void) {
  const [state, set] = useState("Ready");
  const meter = useRef<AnalyserNode | null>(null),
    active = useRef<Recognizer | null>(null),
    stream = useRef<MediaStream | null>(null),
    token = useRef(0);
  const locale = language + "-IN";
  function release() {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    (meter.current?.context as AudioContext | undefined)?.close();
    meter.current = null;
  }
  function stop() {
    token.current++;
    active.current?.abort();
    active.current = null;
    release();
    window.speechSynthesis?.cancel();
    set("Ready");
  }
  useEffect(() => () => stop(), [language]);
  function speak(text: string, onDone?: () => void) {
    stop();
    if (!window.speechSynthesis) {
      notify("Read aloud unavailable.");
      return;
    }
    const key = token.current;
    const msg = new SpeechSynthesisUtterance(text);
    msg.lang = locale;
    msg.onstart = () => {
      if (key === token.current) set("Speaking");
    };
    msg.onend = () => {
      if (key === token.current) {
        set("Ready");
        onDone?.();
      }
    };
    msg.onerror = () => {
      if (key === token.current) {
        set("Ready");
        notify("Voice unavailable. Check installed speech languages.");
      }
    };
    speechSynthesis.speak(msg);
  }
  async function listen(ask: (q: string) => void) {
    if (state !== "Ready") {
      stop();
      return;
    }
    const browser = window as Window & {
      SpeechRecognition?: new () => Recognizer;
      webkitSpeechRecognition?: new () => Recognizer;
    };
    const Rec = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!Rec) {
      notify("Voice input unavailable. Type your question.");
      return;
    }
    const key = ++token.current;
    set("Listening");
    try {
      const input = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (key !== token.current) {
        input.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = input;
      const audio = new AudioContext();
      meter.current = audio.createAnalyser();
      audio.createMediaStreamSource(input).connect(meter.current);
      const rec = (active.current = new Rec());
      rec.lang = locale;
      rec.onresult = (e) => {
        if (key === token.current) {
          release();
          ask(e.results[0][0].transcript);
        }
      };
      rec.onerror = () => {
        if (key === token.current)
          notify("Could not hear your question. Try typing instead.");
      };
      rec.onend = () => {
        if (key === token.current) {
          release();
          set("Ready");
        }
      };
      rec.start();
    } catch {
      if (key === token.current) {
        stop();
        notify("Microphone unavailable. Please type your question.");
      }
    }
  }
  return { speak, state, stop, listen, meter };
}
