import { useEffect, useRef, useState } from "react";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Plus, Minus, RotateCcw } from "lucide-react";
import { paintLocalLayer } from "./retinalFilters";
import sample from "./analysis-example.png";

export type Projection = {
  source?: string;
  demo: boolean;
  left: boolean;
  vessels: boolean;
  hasVesselMask?: boolean;
  localOverlay?: boolean;
  enhanced: boolean;
  contrast: boolean;
  marks: { path: string; color: string; width: number }[];
  masks: { url: string; color: string; opacity: number }[];
};
async function loadMap(p: Projection) {
  const load = async (url: string) => {
    const i = new Image();
    i.src = url;
    await i.decode();
    return i;
  };
  const img = await load(p.demo ? sample : p.source!);
  const canvas = document.createElement("canvas");
  const size = (canvas.width = canvas.height = 1024);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#08101e";
  ctx.fillRect(0, 0, size, size);
  ctx.filter = p.contrast
    ? "contrast(1.35)"
    : p.enhanced
      ? "contrast(1.18) saturate(1.15)"
      : "none";
  if (p.demo) {
    if (p.left) {
      ctx.translate(size, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(
      img,
      p.vessels ? 337 : 520,
      p.vessels ? 474 : 132,
      254,
      254,
      0,
      0,
      size,
      size,
    );
    ctx.filter = "none";
    ctx.scale(size / 260, size / 260);
    for (const m of p.marks) {
      ctx.strokeStyle = m.color;
      ctx.lineWidth = m.width;
      ctx.stroke(new Path2D(m.path));
    }
  } else {
    function fit(image: HTMLImageElement) {
      const k = size / Math.max(image.width, image.height);
      const w = k * image.width,
        h = k * image.height;
      ctx.drawImage(image, (size - w) / 2, (size - h) / 2, w, h);
    }
    fit(img);
    ctx.filter = "none";
    if (p.vessels && !p.hasVesselMask) {
      paintLocalLayer(ctx, size, "vessel");
    } else if (p.localOverlay) {
      paintLocalLayer(ctx, size, "overlay");
    }
    if (p.masks.length) {
      const base = ctx.getImageData(0, 0, size, size);
      for (const mask of p.masks) {
        const layer = await load(mask.url);
        ctx.clearRect(0, 0, size, size);
        fit(layer);
        const pixels = ctx.getImageData(0, 0, size, size).data;
        const rgb = new T.Color(mask.color).convertLinearToSRGB().toArray();
        for (let i = 0; i < pixels.length; i += 4) {
          const alpha = ((pixels[i] * pixels[i + 3]) / 65025) * mask.opacity;
          if (alpha)
            for (let c = 0; c < 3; c++)
              base.data[i + c] += alpha * (255 * rgb[c] - base.data[i + c]);
        }
      }
      ctx.putImageData(base, 0, 0);
    }
  }
  return canvas;
}

// Concentric rings form a concave retinal surface with a rounded outer wall.
// Planar UVs keep the photograph and segmentation in the same coordinate frame.
function cup() {
  const profile: T.Vector2[] = [];
  for (let i = 0; i <= 96; i++) {
    const angle = (i / 96) * 1.2;
    profile.push(
      new T.Vector2(
        Math.sin(angle) / Math.sin(1.2),
        0.37 - (1 - Math.cos(angle)) / Math.sin(1.2),
      ),
    );
  }
  const points = profile;
  const surface = new T.LatheGeometry(points, 192).rotateX(-Math.PI / 2);
  const { position, uv } = surface.attributes;
  for (let i = 0; i < position.count; i++)
    uv.setXY(i, 0.5 + 0.5 * position.getX(i), 0.5 + 0.5 * position.getY(i));
  const wall = [
    new T.Vector2(1, points[96].y),
    new T.Vector2(1.012, points[96].y + 0.007),
    new T.Vector2(1.026, points[96].y + 0.03),
    ...points
      .slice()
      .reverse()
      .map((p) => new T.Vector2(p.x * 1.027, p.y + 0.09)),
  ];
  return [surface, new T.LatheGeometry(wall, 192).rotateX(-Math.PI / 2)];
}
export default function RetinaModel({
  projection,
  onFallback,
}: {
  projection: Projection;
  onFallback: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const actions = useRef<{
    zoom: (factor: number) => void;
    reset: () => void;
    paint: (image: HTMLCanvasElement | null) => void;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const painted = useRef(false);
  const key = JSON.stringify(projection);
  const fallback = useRef(onFallback);
  fallback.current = onFallback;
  useEffect(() => {
    const canvas = ref.current!;
    const context = canvas.getContext("webgl2", {
      alpha: true,
      antialias: true,
    });
    if (!context) {
      fallback.current();
      return;
    }
    const renderer = new T.WebGLRenderer({
      canvas,
      context,
      alpha: true,
      antialias: true,
    });
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    const scene = new T.Scene(),
      camera = new T.OrthographicCamera(-1.16, 1.16, 1.16, -1.16, 0.1, 20);
    camera.position.set(1.38, 0.63, 4);
    const controls = new OrbitControls(camera, canvas);
    controls.enablePan = false;
    controls.minZoom = 0.68;
    controls.maxZoom = 3.2;
    controls.minAzimuthAngle = -1.27;
    controls.maxAzimuthAngle = 1.27;
    controls.minPolarAngle = 0.48;
    controls.maxPolarAngle = 2.66;
    controls.saveState();
    const [bowl, wall] = cup();
    const material = new T.MeshStandardMaterial({
      side: T.DoubleSide,
      roughness: 0.72,
    });
    const pearl = new T.MeshStandardMaterial({
      side: T.DoubleSide,
      color: "#d1dafa",
      roughness: 0.32,
      metalness: 0.24,
    });
    const tissue = new T.Mesh(bowl, material),
      shell = new T.Mesh(wall, pearl);
    scene.add(tissue, shell, new T.HemisphereLight(0xffffff, 0xc1c9e8, 1.75));
    const light = new T.DirectionalLight(0xfff9f4, 2.25);
    light.position.set(-2, 3, 4);
    scene.add(light);
    const draw = () => renderer.render(scene, camera);
    const resize = new ResizeObserver(() => {
      renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
      draw();
    });
    resize.observe(canvas);
    controls.addEventListener("change", draw);
    actions.current = {
      zoom(factor) {
        camera.zoom = T.MathUtils.clamp(camera.zoom * factor, 0.68, 3.2);
        camera.updateProjectionMatrix();
        draw();
      },
      reset() {
        controls.reset();
        draw();
      },
      paint(image) {
        material.map?.dispose();
        tissue.visible = shell.visible = !!image;
        painted.current = !!image;
        material.map = image ? new T.CanvasTexture(image) : null;
        if (material.map) material.map.colorSpace = T.SRGBColorSpace;
        material.needsUpdate = true;
        draw();
      },
    };
    return () => {
      resize.disconnect();
      controls.dispose();
      material.map?.dispose();
      material.dispose();
      pearl.dispose();
      bowl.dispose();
      wall.dispose();
      renderer.dispose();
      actions.current = null;
    };
  }, []);
  useEffect(() => {
    let active = true;
    if (!painted.current) {
      actions.current?.paint(null);
      setLoading(true);
    }
    loadMap(JSON.parse(key))
      .then((image) => {
        if (active) {
          actions.current?.paint(image);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) fallback.current();
      });
    return () => {
      active = false;
    };
  }, [key]);
  return (
    <div className="retinal-stage">
      <canvas
        ref={ref}
        aria-label="Illustrative 3D retinal surface. Drag to rotate and scroll to zoom."
      />
      {loading && <span>Loading model…</span>}
      <div>
        {(
          [
            ["Zoom in", Plus, 1.2],
            ["Zoom out", Minus, 1 / 1.2],
            ["Reset view", RotateCcw, 0],
          ] as const
        ).map(([label, Icon, factor]) => (
          <button
            type="button"
            key={String(label)}
            title={String(label)}
            aria-label={String(label)}
            onClick={() =>
              factor
                ? actions.current?.zoom(Number(factor))
                : actions.current?.reset()
            }
          >
            <Icon />
          </button>
        ))}
      </div>
    </div>
  );
}
