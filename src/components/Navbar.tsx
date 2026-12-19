import { ArrowRight, X } from "lucide-react";
import { useRef, useState } from "react";
export function Brand() {
  return (
    <a className="brand flex items-center" href="/">
      <svg width="1.7em" viewBox="0 0 66 40" fill="none" aria-hidden>
        <path
          stroke="currentColor"
          strokeWidth="5"
          d="M3 26 Q26 -10 55 12 M13 28 Q39 49 63 13"
        />
        <circle cx="33" cy="19" r="10" fill="currentColor" />
        <circle cx="33" cy="19" r="6" fill="#173971" />
        <circle cx="36" cy="16" r="2" fill="white" />
      </svg>
      <span>
        RetinaX <b>AI</b>
      </span>
    </a>
  );
}
export default function Navbar({ start }: { start: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [item, set] = useState("");
  return (
    <header className="flex items-center justify-between">
      <Brand />
      <nav className="flex items-center">
        <a href="/">Home</a>
        {["About", "Technology"].map((x) => (
          <button
            key={x}
            onClick={() => {
              set(x);
              box.current?.showModal();
            }}
          >
            {x}
          </button>
        ))}
      </nav>
      <button
        className="cta flex items-center"
        aria-haspopup="dialog"
        onClick={start}
      >
        Start Screening <ArrowRight size="1em" />
      </button>
      <dialog ref={box}>
        <button
          className="float-right"
          aria-label="Close"
          onClick={() => box.current?.close()}
        >
          <X />
        </button>
        <h2>{item}</h2>
        <p>
          {item === "About"
            ? "RetinaX AI helps you explore eye anatomy and understand screening results with your eye care professional."
            : "The interactive eye is built from individual 3D particles. When a screening is available, the Studio displays the original images and analysis separately from this educational model."}
        </p>
        <a href="/studio">Open AI Studio →</a>
      </dialog>
    </header>
  );
}
