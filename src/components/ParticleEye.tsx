import { useEffect, useRef } from "react";
import * as T from "three";
import fragmentShader from "../shaders/particleFragment.glsl?raw";
import vertexShader from "../shaders/iris.glsl?raw";

function iris(count: number) {
  const g = new T.BufferGeometry(),
    position = new Float32Array(count * 3),
    color = new Float32Array(count * 3),
    grain = new Float32Array(count);
  const { sin, cos, sqrt, exp, random } = Math;
  for (let i = 0; i < count; i++) {
    const layer = i / count,
      fiber = layer > 0.58 && layer < 0.94;
    const angle = fiber
      ? (Math.floor(random() * 1150) * Math.PI) / 575
      : random() * Math.PI * 2;
    const fold =
      0.455 +
      0.037 * sin(13 * angle) +
      0.024 * cos(27 * angle) +
      0.012 * sin(71 * angle);
    let r = fiber ? 0.207 + 0.765 * random() : sqrt(random()) * 0.986;
    if (layer > 0.94)
      r =
        0.955 +
        0.05 * random() +
        random() ** 9 * (0.03 + 0.35 * Math.max(0, cos(angle - 0.65)) ** 14);
    const d = r - fold;
    const a =
      angle +
      (fiber
        ? 0.002 * (random() - 0.5) +
          0.018 * sin(10 * r + angle * 9) * r +
          0.048 * r * r
        : 0);
    const pupil = r < 0.21;
    const ridge = exp(-Math.abs(d) * 23);
    const z = pupil
      ? 0.28
      : 0.51 * sqrt(Math.max(0, 1 - r * r)) +
        0.048 * ridge +
        (fiber ? 0.018 + 0.014 * sin(angle * 105) : -0.016 * random());
    const k =
      (0.54 +
        0.27 * sin(36 * a + 4 * r) +
        0.16 * cos(75 * a - r * 13) +
        0.12 * sin(146 * a)) *
      (0.55 + 0.45 * sin(6 * r - 1));
    const light = pupil
      ? 0
      : Math.max(
          0.01,
          0.045 +
            k * 0.38 +
            ridge * 0.24 +
            (fiber
              ? random() ** 3 * (0.5 + ridge * 0.6)
              : random() ** 12 * 0.42) +
            0.19 * exp(-Math.abs(0.935 - r) * 60),
        );
    position.set([r * cos(a), r * sin(a), z], 3 * i);
    color.set(
      pupil
        ? [0.012, 0.03, 0.066]
        : [
            0.014 + light ** 2 * 0.27,
            0.061 + light * 0.62,
            0.15 + light * 1.22,
          ],
      i * 3,
    );
    grain[i] = random();
  }
  g.setAttribute("position", new T.BufferAttribute(position, 3));
  g.setAttribute("color", new T.BufferAttribute(color, 3));
  g.setAttribute("grain", new T.BufferAttribute(grain, 1));
  return g;
}
export default function ParticleEye() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!,
      mobile = innerWidth < 700,
      count = mobile
        ? 94000
        : navigator.hardwareConcurrency < 6
          ? 173000
          : 355000;
    const g = iris(count),
      gl = canvas.getContext("webgl2", { alpha: true });
    if (!gl) {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      canvas.width = canvas.height = 900;
      const p = g.attributes.position,
        c = g.attributes.color;
      for (let i = 0; i < count; i++) {
        ctx.fillStyle =
          "rgb(" +
          [c.getX(i), c.getY(i), c.getZ(i)]
            .map((x) => Math.round(x * 255))
            .join(",") +
          ")";
        ctx.fillRect(450 + p.getX(i) * 333, 450 - p.getY(i) * 333, 3, 3);
      }
      g.dispose();
      return;
    }
    const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true }),
      scene = new T.Scene(),
      camera = new T.OrthographicCamera(-1.35, 1.35, 1.35, -1.35, 0.1, 10);
    camera.position.z = 4;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const u = {
      uNavClearance: { value: new T.Vector3(0, -1, 0) },
      time: { value: 0 },
      scale: { value: 1 },
      phase: { value: 0 },
      uMouseView: { value: new T.Vector2() },
      uMouseStrength: { value: 0 },
    };
    const material = new T.ShaderMaterial({
      uniforms: u,
      vertexShader,
      fragmentShader,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    });
    const cloud = new T.Points(g, material);
    scene.add(cloud);
    const resize = new ResizeObserver(() => {
      let w = Math.min(
        1900,
        canvas.clientWidth * Math.min(2, devicePixelRatio),
      );
      renderer.setSize(w, w, false);
      u.scale.value = (w / 940) * Math.sqrt(355000 / count);
      renderer.render(scene, camera);
    });
    resize.observe(canvas);
    const target = new T.Vector2();
    const start = performance.now();
    let x = 0,
      y = 0,
      previous = start,
      lastMove = -Infinity;
    function leave() {
      lastMove = -Infinity;
      x = y = 0;
    }
    function move(e: PointerEvent) {
      const rect = canvas.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      if (!e.isPrimary || Math.abs(nx) > 0.5 || Math.abs(ny) > 0.5) {
        leave();
        return;
      }
      // Orthographic projection maps the canvas directly to camera space.
      target.set(
        nx * (camera.right - camera.left),
        ny * (camera.bottom - camera.top),
      );
      if (u.uMouseStrength.value < 0.02) u.uMouseView.value.copy(target);
      lastMove = performance.now();
      y = (e.clientX / innerWidth - 0.5) * 0.14;
      x = (e.clientY / innerHeight - 0.5) * 0.14;
    }
    function draw() {
      const now = performance.now();
      const t = reduced ? 0 : (now - start) / 1000;
      const dt = Math.min(0.1, (now - previous) / 1000);
      previous = now;
      const active = now - lastMove < 1200;
      u.uMouseView.value.lerp(target, 1 - Math.exp(-9 * dt));
      u.uMouseStrength.value = T.MathUtils.damp(
        u.uMouseStrength.value,
        active ? 1 : 0,
        active ? 9 : 4.5,
        dt,
      );
      u.time.value = t;
      u.phase.value = reduced ? 1 : Math.min(1, t / 1.75);
      cloud.rotation.y +=
        (y + 0.02 * Math.sin(t * 0.6) - cloud.rotation.y) * 0.055;
      cloud.rotation.x +=
        (x + 0.015 * Math.sin(t * 0.72) - cloud.rotation.x) * 0.055;
      renderer.render(scene, camera);
    }
    if (!reduced) {
      canvas.addEventListener("pointermove", move);
      canvas.addEventListener("pointerdown", move);
      canvas.addEventListener("pointerleave", leave);
      canvas.addEventListener("pointercancel", leave);
      window.addEventListener("blur", leave);
      renderer.setAnimationLoop(draw);
    } else draw();
    return () => {
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerdown", move);
      canvas.removeEventListener("pointerleave", leave);
      canvas.removeEventListener("pointercancel", leave);
      window.removeEventListener("blur", leave);
      resize.disconnect();
      renderer.setAnimationLoop(null);
      g.dispose();
      material.dispose();
      renderer.dispose();
    };
  }, []);
  return (
    <canvas
      className="eye"
      ref={ref}
      role="img"
      aria-label="A deep blue iris formed from thousands of particles"
    />
  );
}
