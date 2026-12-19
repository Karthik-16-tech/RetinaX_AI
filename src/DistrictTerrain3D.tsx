import { useEffect, useRef, useState } from "react";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Compass, Minus, Plus, RotateCcw } from "lucide-react";

type Landmark = {
  id: string;
  title: string;
  meta: string;
  pos: [number, number, number];
  hub?: boolean;
};

const landmarks: Landmark[] = [
  {
    id: "hub-a",
    title: "District Hub A",
    meta: "Primary Screening & AI Hub",
    pos: [-1.05, 1.52, 0.55],
    hub: true,
  },
  {
    id: "miyun",
    title: "Miyun Central Referral Hospital",
    meta: "0.4 km · 2 specialists active",
    pos: [2.1, 1.35, -0.7],
  },
  {
    id: "tele-tower",
    title: "Telemedicine Specialist Tower",
    meta: "1.2 km · Retina consultant",
    pos: [0.8, 2.25, -2.5],
  },
  {
    id: "centre-b",
    title: "Community Health Centre B",
    meta: "1.8 km · Active queue",
    pos: [-3.15, 1.25, -1.8],
  },
];

export default function DistrictTerrain3D({
  selectedLandmark,
  onSelectLandmark,
}: {
  selectedLandmark: string;
  onSelectLandmark: (id: string) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pinRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const actionsRef = useRef<{
    zoom: (factor: number) => void;
    tilt: (pitch: number) => void;
    reset: () => void;
  } | null>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;
    const context = canvas.getContext("webgl2", {
      alpha: true,
      antialias: true,
    });
    if (!context) {
      setFallback(true);
      return;
    }

    const renderer = new T.WebGLRenderer({
      canvas,
      context,
      alpha: true,
      antialias: true,
    });
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;

    const scene = new T.Scene();
    scene.background = new T.Color(0xf4f7fb);
    scene.fog = new T.Fog(0xf4f7fb, 14, 28);

    const camera = new T.PerspectiveCamera(34, 1, 0.1, 60);
    camera.position.set(6.4, 6.2, 8.2);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 5.5;
    controls.maxDistance = 16;
    controls.maxPolarAngle = Math.PI * 0.44;
    controls.minPolarAngle = 0.25;
    controls.target.set(0, 0.4, -0.7);
    controls.saveState();

    scene.add(new T.HemisphereLight(0xffffff, 0xcbd5e1, 1.35));
    const sun = new T.DirectionalLight(0xffffff, 1.45);
    sun.position.set(8, 12, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 30;
    sun.shadow.camera.left = -8;
    sun.shadow.camera.right = 8;
    sun.shadow.camera.top = 8;
    sun.shadow.camera.bottom = -8;
    scene.add(sun);

    const disposables: { dispose(): void }[] = [];
    const track = <TItem extends { dispose(): void }>(x: TItem) => {
      disposables.push(x);
      return x;
    };

    // Architectural terrain base
    const ground = new T.Mesh(
      track(new T.PlaneGeometry(24, 24)),
      track(new T.MeshStandardMaterial({ color: 0xeef3f8, roughness: 0.94 })),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // Subtle roads
    const roadMat = track(
      new T.MeshStandardMaterial({ color: 0xdbe3ee, roughness: 0.9 }),
    );
    [
      [0, 0.008, 0.4, 16, 0.65],
      [0.4, 0.008, -0.9, 0.65, 14],
      [-2.1, 0.008, -1.6, 12, 0.45],
      [2.1, 0.008, -0.5, 0.45, 12],
    ].forEach(([x, y, z, w, d]) => {
      const road = new T.Mesh(track(new T.BoxGeometry(w, 0.016, d)), roadMat);
      road.position.set(x, y, z);
      road.receiveShadow = true;
      scene.add(road);
    });

    // Green parks
    const parkMat = track(
      new T.MeshStandardMaterial({ color: 0xd1fae5, roughness: 0.95 }),
    );
    [
      [-2.8, 0.01, 2.2, 2.4, 1.8],
      [3.3, 0.01, 1.8, 2.1, 2.2],
      [-0.4, 0.01, -3.7, 3.2, 1.5],
    ].forEach(([x, y, z, w, d]) => {
      const p = new T.Mesh(track(new T.BoxGeometry(w, 0.02, d)), parkMat);
      p.position.set(x, y, z);
      p.receiveShadow = true;
      scene.add(p);
    });

    // Stylized architectural buildings
    const whiteMat = track(
      new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 }),
    );
    const slateMat = track(
      new T.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 }),
    );
    const glassMat = track(
      new T.MeshStandardMaterial({
        color: 0xbae6fd,
        roughness: 0.18,
        metalness: 0.25,
      }),
    );
    const accentMat = track(
      new T.MeshStandardMaterial({
        color: 0x2563eb,
        emissive: 0x1d4ed8,
        emissiveIntensity: 0.25,
      }),
    );

    const addBuilding = (
      x: number,
      z: number,
      w: number,
      h: number,
      d: number,
      mat: T.Material,
    ) => {
      const b = new T.Mesh(track(new T.BoxGeometry(w, h, d)), mat);
      b.position.set(x, h / 2, z);
      b.castShadow = true;
      b.receiveShadow = true;
      scene.add(b);
      return b;
    };

    // Hub A Primary Screening Complex
    addBuilding(-1.1, 0.4, 1.45, 0.9, 1.1, whiteMat);
    addBuilding(-1.1, 0.4, 1.5, 0.16, 1.14, glassMat);
    addBuilding(-0.95, 0.4, 0.72, 1.32, 0.72, whiteMat);
    addBuilding(-0.95, 0.4, 0.55, 0.08, 0.55, accentMat).position.y = 1.36;

    // Miyun Central Referral Hospital + rooftop medical cross
    addBuilding(2.1, -0.7, 1.55, 0.95, 1.05, whiteMat);
    addBuilding(2.4, -0.25, 0.75, 0.68, 0.68, glassMat);
    const crossA = addBuilding(2.1, -0.7, 0.48, 0.06, 0.14, accentMat);
    crossA.position.y = 0.98;
    const crossB = addBuilding(2.1, -0.7, 0.14, 0.06, 0.48, accentMat);
    crossB.position.y = 0.98;

    // Telemedicine Specialist Tower
    addBuilding(0.8, -2.5, 1.05, 1.95, 1.05, glassMat);
    addBuilding(0.8, -2.5, 1.1, 0.28, 1.1, whiteMat).position.y = 1.85;

    // Community Health Centre B
    addBuilding(-3.15, -1.8, 1.25, 0.78, 0.95, whiteMat);
    addBuilding(-3.15, -1.8, 0.95, 0.12, 0.7, glassMat).position.y = 0.84;

    // Context urban blocks
    [
      [-3.8, 0.4, 0.9, 0.55, 0.8],
      [-3.4, -3.5, 1.1, 0.7, 0.9],
      [3.6, -2.6, 0.95, 0.85, 0.85],
      [1.3, 2.1, 1.1, 0.5, 0.75],
      [3.8, 0.9, 0.85, 0.65, 0.85],
      [-1.4, -3.9, 1.0, 0.6, 0.8],
      [-0.2, 2.6, 0.9, 0.45, 0.8],
    ].forEach(([x, z, w, h, d]) => addBuilding(x, z, w, h, d, slateMat));

    // Stylized trees
    const treeMat = track(
      new T.MeshStandardMaterial({ color: 0x86efac, roughness: 0.85 }),
    );
    const trunkMat = track(
      new T.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.9 }),
    );
    [
      [-2.2, 1.8],
      [-3.2, 2.4],
      [2.9, 1.5],
      [3.6, 2.1],
      [-0.2, -3.3],
      [1.9, 1.5],
      [-1.9, -0.7],
    ].forEach(([x, z]) => {
      const trunk = new T.Mesh(
        track(new T.CylinderGeometry(0.04, 0.05, 0.22, 8)),
        trunkMat,
      );
      trunk.position.set(x, 0.11, z);
      const canopy = new T.Mesh(
        track(new T.SphereGeometry(0.19, 10, 10)),
        treeMat,
      );
      canopy.position.set(x, 0.34, z);
      canopy.castShadow = true;
      scene.add(trunk, canopy);
    });

    // Pulsing Hub A radar ring
    const ringMat = track(
      new T.MeshBasicMaterial({
        color: 0x06b6d4,
        transparent: true,
        opacity: 0.65,
        side: T.DoubleSide,
      }),
    );
    const radarRing = new T.Mesh(
      track(new T.RingGeometry(1.02, 1.15, 48)),
      ringMat,
    );
    radarRing.rotation.x = -Math.PI / 2;
    radarRing.position.set(-1.1, 0.03, 0.4);
    scene.add(radarRing);

    // Glowing cyan 3D arcs from Hub A to the 3 consultant facilities
    const arcMat = track(
      new T.MeshBasicMaterial({
        color: 0x0ea5e9,
        transparent: true,
        opacity: 0.8,
      }),
    );
    const hubTop = new T.Vector3(-1.1, 1.35, 0.4);
    [
      new T.Vector3(2.1, 1.05, -0.7),
      new T.Vector3(0.8, 1.95, -2.5),
      new T.Vector3(-3.15, 0.9, -1.8),
    ].forEach((dest) => {
      const mid = hubTop.clone().add(dest).multiplyScalar(0.5);
      mid.y += 1.2;
      const curve = new T.QuadraticBezierCurve3(hubTop, mid, dest);
      const tube = new T.Mesh(
        track(new T.TubeGeometry(curve, 32, 0.03, 8, false)),
        arcMat,
      );
      scene.add(tube);
    });

    let lastW = 0,
      lastH = 0,
      resizeRaf = 0;
    const applySize = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h || (w === lastW && h === lastH)) return;
      lastW = w;
      lastH = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    applySize();
    const resize = new ResizeObserver(() => {
      cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(applySize);
    });
    resize.observe(host);

    actionsRef.current = {
      zoom(factor) {
        const dir = camera.position.clone().sub(controls.target);
        const len = T.MathUtils.clamp(dir.length() * factor, 5.5, 16);
        camera.position.copy(controls.target).add(dir.setLength(len));
        controls.update();
      },
      tilt(pitch) {
        const dir = camera.position.clone().sub(controls.target);
        const len = dir.length();
        const sph = new T.Spherical().setFromVector3(dir);
        sph.phi = T.MathUtils.clamp(pitch, 0.28, 1.25);
        dir.setFromSpherical(sph).setLength(len);
        camera.position.copy(controls.target).add(dir);
        controls.update();
      },
      reset() {
        controls.reset();
        camera.position.set(6.4, 6.2, 8.2);
        controls.target.set(0, 0.4, -0.7);
        controls.update();
      },
    };

    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const proj = new T.Vector3();

    const loop = (t: number) => {
      controls.update();
      if (!reduce) {
        const s = 1 + 0.26 * Math.sin(t * 0.003);
        radarRing.scale.setScalar(s);
        ringMat.opacity = 0.72 - (s - 1) * 1.6;
      }

      landmarks.forEach((lm, idx) => {
        const btn = pinRefs.current[idx];
        if (!btn) return;
        proj.set(lm.pos[0], lm.pos[1], lm.pos[2]).project(camera);
        const x = (proj.x * 0.5 + 0.5) * host.clientWidth;
        const y = (-proj.y * 0.5 + 0.5) * host.clientHeight;
        btn.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
      });

      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(resizeRaf);
      resize.disconnect();
      controls.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      actionsRef.current = null;
    };
  }, []);

  return (
    <div className="di-terrain-stage" ref={hostRef}>
      {fallback ? (
        <div className="di-globe-fallback">3D Terrain requires WebGL 2</div>
      ) : (
        <canvas
          ref={canvasRef}
          aria-label="3D Urban Healthcare District Terrain around District Hub A"
        />
      )}

      <div className="di-terrain-badge">
        <strong>District Hub A — 3D Terrain Zoom</strong>
        <span>3D MODEL VIEW</span>
      </div>

      {landmarks.map((lm, i) => (
        <button
          key={lm.id}
          ref={(el) => {
            pinRefs.current[i] = el;
          }}
          type="button"
          className={
            "di-landmark-pin" +
            (lm.hub ? " hub" : "") +
            (selectedLandmark === lm.id ? " active" : "")
          }
          onClick={() => onSelectLandmark(lm.id)}
        >
          <b>{lm.title}</b>
          <span>{lm.meta}</span>
        </button>
      ))}

      <div className="di-terrain-controls" role="group" aria-label="3D map controls">
        <button
          type="button"
          title="3D Isometric view"
          onClick={() => actionsRef.current?.tilt(0.88)}
        >
          3D
        </button>
        <button
          type="button"
          title="Top pitch view"
          onClick={() => actionsRef.current?.tilt(0.32)}
        >
          Pitch
        </button>
        <button
          type="button"
          title="Compass reset"
          aria-label="Compass reset"
          onClick={() => actionsRef.current?.reset()}
        >
          <Compass />
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => actionsRef.current?.zoom(0.85)}
        >
          <Plus />
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => actionsRef.current?.zoom(1.18)}
        >
          <Minus />
        </button>
        <button
          type="button"
          aria-label="Reset view"
          onClick={() => actionsRef.current?.reset()}
        >
          <RotateCcw />
        </button>
      </div>
    </div>
  );
}
