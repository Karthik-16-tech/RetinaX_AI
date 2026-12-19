import { useEffect, useRef, useState } from "react";
import * as T from "three";
import { environment } from "../environment";
import { vertex, fragment } from "../shaders/shaders";
import {
  patientVertex,
  patientFragment,
} from "../shaders/patientRetinaShaders";
import {
  buildCapillaryBulgeGeometry,
  buildPatientRetinaCloud,
  computeStructureColors,
  structureTagMap,
  type PatientMasks,
  type PatientRetinaCloud,
  type StudioMode,
  type StructureId,
} from "../patientRetinaData";

// Front is +Z. Each grain owns a rest position and an exploded position.
function anatomy(count: number) {
  const geo = new T.BufferGeometry(),
    rand = Math.random;
  const seed = new Float32Array(count),
    parts = seed.slice();
  const base = new Float32Array(count * 3),
    open = base.slice(),
    norm = base.slice(),
    colors = base.slice();
  const { cos, sin, sqrt, PI } = Math;
  for (let i = 0; i < count; i++) {
    const a = rand() * PI * 2,
      k = i / count;
    let p = new T.Vector3(),
      part = 0,
      shade = 0.8,
      offset = 0;
    if (k < 0.31) {
      const z = rand() * 1.76 - 1,
        r = sqrt(1 - z * z);
      p.set(r * cos(a), r * sin(a), z);
    } else if (k < 0.43) {
      const r = 0.65 * sqrt(rand());
      p.set(r * cos(a), r * sin(a), 0.76 + 0.33 * (1 - (r * r) / 0.4225));
      part = 1;
      offset = 1.22;
    } else if (k < 0.56) {
      const r = 0.15 + 0.46 * rand();
      p.set(r * cos(a), r * sin(a), 0.79 + 0.025 * sin(r * 6));
      part = 2;
      offset = 0.69;
      shade = 0.07 + 0.27 * (0.5 + 0.5 * sin(a * 132));
    } else if (k < 0.65) {
      const z = rand() * 2 - 1,
        r = 0.41 * sqrt(1 - z * z);
      p.set(r * cos(a), r * sin(a), 0.54 + 0.185 * z);
      part = 3;
      offset = 0.38;
    } else if (k < 0.84) {
      const z = rand() * 1.12 - 0.95,
        r = sqrt(0.95 ** 2 - z * z);
      p.set(r * cos(a), r * sin(a), z);
      part = 4;
      shade = 0.13;
      offset = -0.48;
    } else if (k < 0.96) {
      const branch = Math.floor(rand() * 13),
        t = rand(),
        fork = Math.floor(rand() * 5);
      const theta =
        branch * 2.4 +
        0.12 * sin(t * 6 + branch) +
        0.026 * cos(t * 19) +
        Math.max(0, t - 0.25 - 0.09 * fork) * (fork - 2) * 0.26;
      const r = 1.43 * t,
        jitter = 0.012 * (1 - t) + 0.004;
      p.set(
        0.925 * sin(r) * cos(theta) + jitter * rand(),
        0.925 * sin(r) * sin(theta) + jitter * rand(),
        -0.925 * cos(r),
      );
      part = 5;
      shade = 1.65;
      offset = -0.48;
    } else {
      p.set(0.094 * cos(a), 0.094 * sin(a), -1.38 + 0.45 * rand());
      part = 6;
      offset = -0.48;
    }
    seed[i] = rand();
    parts[i] = part;
    p.toArray(base, 3 * i);
    p.clone()
      .normalize()
      .toArray(norm, 3 * i);
    p.z += offset;
    p.toArray(open, 3 * i);
    colors.set([shade * 0.87, shade, shade * 1.11], 3 * i);
  }
  for (const [key, value] of Object.entries({
    position: base.slice(),
    origin: base.slice(),
    normal: norm,
    previousNormal: norm,
    color: colors,
    previousColor: colors,
    seed,
    part: parts,
  }))
    geo.setAttribute(key, new T.BufferAttribute(value, value.length / count));
  return { geo, base, open, parts };
}

export type PatientAnnotation = {
  title: string;
  subtitle: string;
};

export default function ParticleRetina({
  step,
  mask,
  patientImage,
  patientMasks,
  studioMode = "your-retina",
  activeStructure = "complete",
  annotation,
  onPatientReady,
}: {
  step: number;
  mask?: string;
  patientImage?: string;
  patientMasks?: PatientMasks;
  studioMode?: StudioMode;
  activeStructure?: StructureId;
  annotation?: PatientAnnotation;
  onPatientReady?: (info: {
    detectedInScan: Record<number, boolean>;
    hasClinicalMasks: boolean;
  }) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    target = useRef(step),
    overlay = useRef<T.Group | null>(null),
    patientGroupRef = useRef<T.Group | null>(null),
    capillaryRef = useRef<T.Points | null>(null),
    patientCloudRef = useRef<PatientRetinaCloud | null>(null),
    patientMatRef = useRef<T.ShaderMaterial | null>(null),
    patientGeoRef = useRef<T.BufferGeometry | null>(null),
    activeStructureRef = useRef<StructureId>(activeStructure),
    studioModeRef = useRef<StudioMode>(studioMode),
    hasPatientRef = useRef(!!patientImage),
    loadedImageRef = useRef<string | undefined>(undefined),
    camTargetRef = useRef({ yaw: 0, pitch: 0, zoom: 1, panX: 0, panY: 0 }),
    morphTimerRef = useRef({ curveStart: 0, colorStart: 0, expandStart: 0 });

  const [failed, fail] = useState(false);

  target.current = step;
  activeStructureRef.current = activeStructure;
  studioModeRef.current = studioMode;
  hasPatientRef.current = !!patientImage;

  useEffect(() => {
    const el = canvas.current!,
      context = el.getContext("webgl2", { alpha: true, antialias: true });
    if (!context) {
      fail(true);
      return;
    }
    const renderer = new T.WebGLRenderer({
        canvas: el,
        context,
        alpha: true,
        antialias: true,
      }),
      world = new T.Scene(),
      camera = new T.PerspectiveCamera(16, 1, 0.1, 60);
    camera.position.set(0, 0.82, 19.5);
    camera.lookAt(0, 0, 0);

    const u = {
      time: { value: 0 },
      theme: { value: 0 },
      lightLevel: { value: 0.93 },
      size: { value: new T.Vector2() },
      spread: { value: 0 },
      scalePx: { value: 2 },
      finish: { value: 1 },
      compact: { value: 0 },
      hover: { value: 0 },
      cursor: { value: new T.Vector2() },
      phase: { value: 0 },
      selected: { value: -1 },
    };
    const { tiers } = environment(world, u);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mobile = innerWidth < 760;
    const { geo, base, open, parts } = anatomy(
      mobile ? 72000 : reduce ? 128000 : 165000,
    );
    const material = new T.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: u,
      vertexColors: true,
    });
    const cloud = new T.Points(geo, material),
      model = new T.Group();
    model.add(cloud);
    world.add(model);

    overlay.current = new T.Group();
    model.add(overlay.current);

    const patientGroup = new T.Group();
    patientGroupRef.current = patientGroup;
    model.add(patientGroup);

    // Build reusable educational capillary bulge points for Microaneurysms zoom
    const capData = buildCapillaryBulgeGeometry();
    const capGeo = new T.BufferGeometry();
    capGeo.setAttribute("position", new T.BufferAttribute(capData.positions, 3));
    capGeo.setAttribute("curvedPos", new T.BufferAttribute(capData.positions, 3));
    capGeo.setAttribute("origColor", new T.BufferAttribute(capData.colors, 3));
    capGeo.setAttribute("prevColor", new T.BufferAttribute(capData.colors, 3));
    capGeo.setAttribute("targetColor", new T.BufferAttribute(capData.colors, 3));
    capGeo.setAttribute(
      "featureTag",
      new T.BufferAttribute(new Float32Array(capData.seeds.length).fill(3), 1),
    );
    capGeo.setAttribute("seed", new T.BufferAttribute(capData.seeds, 1));

    const capMat = new T.ShaderMaterial({
      vertexShader: patientVertex,
      fragmentShader: patientFragment,
      uniforms: {
        uTime: { value: 0 },
        uCurveMix: { value: 1 },
        uColorMix: { value: 1 },
        uExpand: { value: 0 },
        uActiveFeature: { value: 3 },
        uScalePx: { value: 2.2 },
        uIsCapillary: { value: 1 },
      },
      transparent: true,
    });
    const capPoints = new T.Points(capGeo, capMat);
    capPoints.visible = false;
    capillaryRef.current = capPoints;
    patientGroup.add(capPoints);

    let last = -1,
      yaw = 0,
      pitch = 0,
      zoom = 1,
      panX = 0,
      panY = 0,
      angle = -0.52,
      scale = 1.27;
    let dragYaw = 0,
      dragPitch = 0,
      dragZoom = 1;

    const resize = new ResizeObserver(() => {
      const w = el.clientWidth,
        h = el.clientHeight,
        d = Math.min(devicePixelRatio, 1.7);
      if (!w || !h) return;
      renderer.setPixelRatio(d);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      u.size.value.set(w, h);
      u.scalePx.value = Math.max(1.65, h / 258) * d;
      if (patientMatRef.current)
        patientMatRef.current.uniforms.uScalePx.value = u.scalePx.value;
      capMat.uniforms.uScalePx.value = u.scalePx.value;
    });
    resize.observe(el);

    el.onpointerdown = (e) => el.setPointerCapture(e.pointerId);
    el.onpointermove = (e) => {
      if (el.hasPointerCapture(e.pointerId)) {
        dragYaw += e.movementX * 0.009;
        dragPitch += e.movementY * 0.009;
      }
    };
    el.ondblclick = () => {
      dragZoom = 1;
      dragYaw = dragPitch = 0;
    };
    el.onwheel = (e) => {
      e.preventDefault();
      dragZoom = T.MathUtils.clamp(
        dragZoom * Math.exp(-e.deltaY * 0.001),
        0.55,
        2.2,
      );
    };

    const pos = geo.attributes.position,
      origin = geo.attributes.origin;
    for (let i = 0; i < pos.count; i++)
      pos.setXYZ(
        i,
        Math.random() * 4 - 2,
        Math.random() * 4 - 2,
        Math.random() * 3,
      );

    let start = 0;
    renderer.setAnimationLoop((ms) => {
      const s = hasPatientRef.current ? 3 : target.current;
      const patientActive =
        hasPatientRef.current && !!patientMatRef.current && !!patientGeoRef.current;

      cloud.visible = !patientActive;
      patientGroup.visible = patientActive;

      if (s !== last) {
        const t = T.MathUtils.smoothstep(u.phase.value, 0, 1);
        for (let i = 0; i < pos.count; i++) {
          const part = parts[i],
            hide =
              s === 2
                ? (part === 0 || part === 4) && base[i * 3] > 0.04
                : s >= 3 && (part < 4 || part === 6);
          for (let j = 0; j < 3; j++) {
            const n = 3 * i + j;
            origin.array[n] =
              last < 0
                ? pos.array[n]
                : T.MathUtils.lerp(origin.array[n], pos.array[n], t);
            pos.array[n] = hide ? 0 : (s === 1 ? open : base)[n];
          }
        }
        origin.needsUpdate = pos.needsUpdate = true;
        last = s;
        start = ms;
        if (!patientActive) {
          dragZoom = 1;
          dragYaw = dragPitch = 0;
        }
      }

      u.phase.value = reduce ? 1 : Math.min(1, (ms - start) / 1150);
      u.time.value = reduce ? 0 : ms * 0.001;

      if (patientMatRef.current) {
        const pm = patientMatRef.current;
        const timers = morphTimerRef.current;
        if (!timers.curveStart) timers.curveStart = ms;
        pm.uniforms.uTime.value = u.time.value;
        pm.uniforms.uCurveMix.value = reduce
          ? 1
          : Math.min(1, Math.max(0, (ms - timers.curveStart - 180) / 1550));
        pm.uniforms.uColorMix.value = reduce
          ? 1
          : Math.min(1, (ms - timers.colorStart) / 720);
        pm.uniforms.uExpand.value = reduce
          ? 1
          : Math.min(1, (ms - timers.expandStart) / 850);
        pm.uniforms.uScalePx.value = u.scalePx.value;

        capMat.uniforms.uTime.value = u.time.value;
        capMat.uniforms.uExpand.value = pm.uniforms.uExpand.value;
        capMat.uniforms.uScalePx.value = u.scalePx.value;
      }

      const f = reduce ? 1 : 0.085;
      const desired = camTargetRef.current;
      const baseAngle = patientActive
        ? desired.yaw
        : s === 0
          ? -0.52
          : s === 1
            ? -1.14
            : s === 2
              ? -1.12
              : 0;
      const baseScale = patientActive
        ? 1.56 * desired.zoom
        : s === 0
          ? 1.32
          : s === 1
            ? 0.95
            : s === 2
              ? 1.39
              : 1.48;

      angle += (baseAngle - angle) * f;
      pitch += (desired.pitch - pitch) * f;
      zoom += (dragZoom - zoom) * f;
      panX += (desired.panX - panX) * f;
      panY += (desired.panY - panY) * f;

      const finalScale =
        baseScale * Math.min(1, camera.aspect * 1.22) * (patientActive ? dragZoom : zoom);
      scale += (finalScale - scale) * f;

      model.scale.setScalar(scale);
      model.rotation.set(pitch + dragPitch, angle + dragYaw, 0);
      model.position.set(
        panX,
        (camera.aspect < 1 ? 1.05 : 0.36) + panY,
        0,
      );

      tiers.forEach(({ rim, mesh }, i) => {
        rim.value.z = u.time.value * 0.24 + i * 0.23;
        mesh.position.y = 0.022 * Math.sin(u.time.value + i);
        rim.value.w = 0.085;
      });

      renderer.render(world, camera);
    });

    return () => {
      renderer.setAnimationLoop(null);
      resize.disconnect();
      capGeo.dispose();
      capMat.dispose();
      world.traverse((o) => {
        if (o instanceof T.Mesh || o instanceof T.Points) {
          o.geometry.dispose();
          o.material.dispose();
        }
      });
      renderer.dispose();
      overlay.current = null;
      patientGroupRef.current = null;
      capillaryRef.current = null;
    };
  }, []);

  // Build / rebuild patient retinal particle cloud when image or mode changes
  useEffect(() => {
    const group = patientGroupRef.current;
    if (!group || !patientImage) {
      loadedImageRef.current = undefined;
      patientCloudRef.current = null;
      if (patientGeoRef.current) {
        group?.children.forEach((c) => {
          if (c !== capillaryRef.current && c instanceof T.Points) {
            c.geometry.dispose();
            c.material.dispose();
            group.remove(c);
          }
        });
        patientGeoRef.current = null;
        patientMatRef.current = null;
      }
      return;
    }

    let alive = true;
    const keepCurved =
      loadedImageRef.current === patientImage && !!patientMatRef.current;
    const grid = innerWidth < 760 ? 150 : 216;
    buildPatientRetinaCloud(patientImage, patientMasks, studioMode, grid)
      .then((cloudData) => {
        if (!alive || !patientGroupRef.current) return;
        loadedImageRef.current = patientImage;

        group.children.forEach((c) => {
          if (c !== capillaryRef.current && c instanceof T.Points) {
            c.geometry.dispose();
            c.material.dispose();
            group.remove(c);
          }
        });

        const initialColors = computeStructureColors(
          cloudData.origColor,
          cloudData.featureTag,
          activeStructureRef.current,
        );

        const pGeo = new T.BufferGeometry();
        pGeo.setAttribute(
          "position",
          new T.BufferAttribute(cloudData.flatPos, 3),
        );
        pGeo.setAttribute(
          "curvedPos",
          new T.BufferAttribute(cloudData.curvedPos, 3),
        );
        pGeo.setAttribute(
          "origColor",
          new T.BufferAttribute(cloudData.origColor, 3),
        );
        pGeo.setAttribute(
          "prevColor",
          new T.BufferAttribute(cloudData.origColor.slice(), 3),
        );
        pGeo.setAttribute(
          "targetColor",
          new T.BufferAttribute(initialColors, 3),
        );
        pGeo.setAttribute(
          "featureTag",
          new T.BufferAttribute(cloudData.featureTag, 1),
        );
        pGeo.setAttribute("seed", new T.BufferAttribute(cloudData.seed, 1));

        const pMat = new T.ShaderMaterial({
          vertexShader: patientVertex,
          fragmentShader: patientFragment,
          uniforms: {
            uTime: { value: 0 },
            uCurveMix: { value: keepCurved ? 1 : 0 },
            uColorMix: { value: 1 },
            uExpand: { value: 0 },
            uActiveFeature: {
              value: structureTagMap[activeStructureRef.current],
            },
            uScalePx: { value: 2.0 },
            uIsCapillary: { value: 0 },
          },
        });

        const pts = new T.Points(pGeo, pMat);
        group.add(pts);

        patientCloudRef.current = cloudData;
        patientGeoRef.current = pGeo;
        patientMatRef.current = pMat;
        const now = performance.now();
        morphTimerRef.current = {
          curveStart: keepCurved ? now - 2500 : now,
          colorStart: now,
          expandStart: now,
        };

        onPatientReady?.({
          detectedInScan: cloudData.detectedInScan,
          hasClinicalMasks: cloudData.hasClinicalMasks,
        });
      })
      .catch(() => {});

    return () => {
      alive = false;
    };
  }, [patientImage, patientMasks, studioMode]);

  // Smooth GPU transition & camera focus whenever activeStructure or mode changes
  useEffect(() => {
    const cloudData = patientCloudRef.current;
    const geo = patientGeoRef.current;
    const mat = patientMatRef.current;
    const cap = capillaryRef.current;

    if (!cloudData || !geo || !mat || !patientImage) {
      camTargetRef.current = { yaw: 0, pitch: 0, zoom: 1, panX: 0, panY: 0 };
      if (cap) cap.visible = false;
      return;
    }

    const prevAttr = geo.attributes.prevColor as T.BufferAttribute;
    const targAttr = geo.attributes.targetColor as T.BufferAttribute;
    const prevArr = prevAttr.array as Float32Array;
    const targArr = targAttr.array as Float32Array;
    const mixAmt = T.MathUtils.smoothstep(mat.uniforms.uColorMix.value, 0, 1);

    for (let i = 0; i < prevArr.length; i++) {
      prevArr[i] = T.MathUtils.lerp(prevArr[i], targArr[i], mixAmt);
    }

    const nextColors = computeStructureColors(
      cloudData.origColor,
      cloudData.featureTag,
      activeStructure,
    );
    targArr.set(nextColors);
    prevAttr.needsUpdate = true;
    targAttr.needsUpdate = true;

    const tag = structureTagMap[activeStructure];
    mat.uniforms.uActiveFeature.value = tag;
    morphTimerRef.current.colorStart = performance.now();
    morphTimerRef.current.expandStart = performance.now();

    if (activeStructure === "complete") {
      camTargetRef.current = {
        yaw: -0.22,
        pitch: 0.04,
        zoom: 1.0,
        panX: 0,
        panY: 0,
      };
      if (cap) cap.visible = false;
    } else if (activeStructure === "vessels") {
      camTargetRef.current = {
        yaw: -0.18,
        pitch: 0.02,
        zoom: 1.18,
        panX: 0,
        panY: 0,
      };
      if (cap) cap.visible = false;
    } else {
      const [cx, cy] = cloudData.centroids[tag] || [0, 0];
      camTargetRef.current = {
        yaw: cx * 0.42,
        pitch: -cy * 0.35,
        zoom: activeStructure === "microaneurysms" ? 1.38 : 1.28,
        panX: -cx * 0.45,
        panY: -cy * 0.35,
      };
      if (cap) {
        const showCap =
          activeStructure === "microaneurysms" && studioMode === "educational";
        cap.visible = showCap;
        cap.position.set(cx * 0.65, cy * 0.65, 0);
      }
    }
  }, [activeStructure, studioMode, patientImage]);

  // Legacy mask overlay for non-patient educational mode
  useEffect(() => {
    const group = overlay.current;
    if (!mask || !group || step !== 3 || patientImage) return;
    let active = true;
    const image = new Image();
    image.onload = () => {
      if (!active) return;
      const c = document.createElement("canvas");
      c.width = c.height = 384;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(image, 0, 0, 384, 384);
      let pixels: Uint8ClampedArray;
      try {
        pixels = ctx.getImageData(0, 0, 384, 384).data;
      } catch {
        return;
      }
      const coords = [];
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] < 128 || pixels[i + 3] < 128) continue;
        const x = (((i / 4) % 384) - 192) / 210,
          y = (192 - Math.floor(i / 1536)) / 210;
        if (x * x + y * y < 0.83)
          coords.push(x, y, -Math.sqrt(0.91 ** 2 - x * x - y * y));
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.Float32BufferAttribute(coords, 3));
      group.add(
        new T.Points(
          geo,
          new T.PointsMaterial({ color: 0xff922d, size: 0.018 }),
        ),
      );
    };
    image.src = mask;
    return () => {
      active = false;
      group.children.forEach((o) => {
        if (o instanceof T.Points) {
          o.geometry.dispose();
          o.material.dispose();
        }
      });
      group.clear();
    };
  }, [mask, step, patientImage]);

  return (
    <>
      {failed && (
        <span className="absolute top-1/3 left-1/3">3D view needs WebGL 2</span>
      )}
      <canvas
        className="anatomy"
        ref={canvas}
        aria-label="Illustrative 3D particle retina. Drag to rotate, scroll to zoom, double-click to reset."
      />
    </>
  );
}
