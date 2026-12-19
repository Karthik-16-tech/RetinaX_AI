import { useEffect, useRef } from "react";

export function BackgroundTitle({ text = "RETINAX" }: { text?: string }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;

    let raf = 0;
    let last = performance.now();
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;

    const onMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      const ny = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
      targetX = -nx * 18;
      targetY = -ny * 12;
    };

    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const damping = 1 - Math.exp(-dt * 5.0);
      currentX += (targetX - currentX) * damping;
      currentY += (targetY - currentY) * damping;

      el.style.setProperty("--text-x", `${currentX.toFixed(2)}px`);
      el.style.setProperty("--text-y", `${currentY.toFixed(2)}px`);
      raf = requestAnimationFrame(tick);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    raf = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="cinematic-title"
      style={{
        position: "absolute",
        zIndex: 1,
        top: "47%",
        left: "50%",
        width: "max-content",
        pointerEvents: "none",
        userSelect: "none",
        whiteSpace: "nowrap",
        fontFamily: '"Urbanist Variable", sans-serif',
        fontSize: "19vw",
        fontWeight: 900,
        lineHeight: 1,
        letterSpacing: "-0.025em",
        wordSpacing: "0.08em",
        background:
          "linear-gradient(180deg, #76A9F8 0%, #3478E8 50%, #548FF0 100%)",
        backgroundClip: "text",
        WebkitBackgroundClip: "text",
        WebkitTextFillColor: "transparent",
        WebkitTextStroke: "2.25px rgba(52, 120, 232, 0.55)",
        filter: "blur(0.33vw)",
        opacity: 0.92,
        transform:
          "translate(calc(-50% + var(--text-x, 0px)), calc(-50% + var(--text-y, 0px))) scaleX(1.21)",
      }}
    >
      {text}
    </div>
  );
}
