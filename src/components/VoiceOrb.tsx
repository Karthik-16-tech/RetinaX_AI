import { useEffect, useRef, type RefObject } from "react";
import * as T from "three";

export function VoiceOrb({
  meter,
  state,
  motion,
  onClick,
}: {
  meter: RefObject<AnalyserNode | null>;
  state: string;
  motion: boolean;
  onClick: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    bars = useRef<HTMLSpanElement>(null);
  const live = useRef({ state, motion });
  live.current = { state, motion };
  useEffect(() => {
    const el = canvas.current!;
    const gl = el.getContext("webgl2", { alpha: true, antialias: true });
    if (!gl) return;
    const renderer = new T.WebGLRenderer({
      canvas: el,
      context: gl,
      alpha: true,
      antialias: true,
    });
    const scene = new T.Scene(),
      camera = new T.OrthographicCamera(-2.2, 2.2, 1.42, -1.42, 0.1, 20);
    camera.position.z = 6;
    const group = new T.Group();
    scene.add(group);
    const resize = new ResizeObserver(() =>
      renderer.setSize(
        Math.min(960, el.clientWidth * 2),
        Math.min(770, el.clientHeight * 2),
        false,
      ),
    );
    resize.observe(el);
    const u = {
      t: { value: 0 },
      power: { value: 0 },
      thought: { value: 0 },
      pixel: { value: 1 },
      blink: { value: 0 },
      mouth: { value: 0 },
      rounding: { value: 0 },
      listen: { value: 0 },
    };
    // Elliptical latitude lines wrap the outer head; features live on the front hemisphere.
    const positions: number[] = [],
      data: number[] = [];
    function dot(
      x: number,
      y: number,
      z: number,
      kind: number,
      size: number,
      opacity: number,
    ) {
      positions.push(x, y, z);
      data.push(kind, size, opacity, Math.random());
    }
    const radius = 1.055;
    const tau = Math.PI * 2;
    for (let row = 0; row < 72; row++) {
      const a = (row / 71) * Math.PI;
      const r = Math.sin(a);
      const n = Math.ceil(198 * r);
      for (let j = 0; j < n; j++) {
        const b = (tau * (j + 0.5 * (row % 2))) / n;
        const x = radius * Math.cos(b) * r,
          y = radius * Math.cos(a),
          z = radius * Math.sin(b) * r;
        const rim = Math.pow(1 - Math.abs(z), 2);
        if (z < 0 && rim < 0.24) continue;
        const light = 0.68 + 0.32 * Math.sin(b * 2 + a * 3);
        dot(x, y, z, 0, 1.66 + rim * 1.42, 0.026 + rim * 0.91 * light);
      }
    }
    for (let i = 0; i < 2600; i++) {
      const a = tau * Math.random(),
        s = 1 + (Math.random() - 0.53) * 0.105;
      dot(
        radius * Math.cos(a) * s,
        radius * Math.sin(a) * s,
        (Math.random() - 0.5) * 0.64,
        1,
        0.75 + 1.76 * Math.random(),
        0.1 + Math.random() * 0.53,
      );
    }
    for (const side of [-1, 1]) {
      // Rounded eyes and a small pair of floating listening arcs.
      for (let i = 0; i < 740; i++) {
        const x = (Math.random() - 0.5) * 0.149,
          y = (Math.random() - 0.5) * 0.385;
        if (Math.hypot(x, Math.max(0, Math.abs(y) - 0.119)) < 0.074)
          dot(side * 0.443 + x, y, 0.88, 2, 2.9, 0.92);
      }
      for (let i = 0; i < 140; i++) {
        const a = (i / 139) * Math.PI;
        dot(
          side * (1.115 + 0.132 * Math.sin(a)),
          0.244 * Math.cos(a) - 0.125,
          0.01,
          4,
          2.5 + Math.sin(a) * 3.6,
          0.18 + 0.7 * Math.sin(a),
        );
      }
    }
    for (let i = 0; i < 780; i++) {
      const a = (tau * i) / 780;
      dot(Math.cos(a), Math.sin(a), 0.9, 3, 5 + Math.random() * 2, 0.9);
    }
    // Orbit samples store their angular coordinates, so highlights follow each path.
    for (let band = 0; band < 3; band++) {
      const count = band === 0 ? 560 : 310;
      for (let i = 0; i < count; i++) {
        dot(
          (tau * i) / count,
          band,
          0,
          5,
          band === 0 ? 1.82 : 1.35,
          band === 0 ? 0.78 : 0.45,
        );
      }
      for (let j = 0; j < 4; j++)
        dot((j * tau) / 4, band, 0, 6, band === 0 ? 7 : 4.4, 0.95);
    }
    for (let i = 0; i < 620; i++) {
      const a = tau * Math.random(),
        r = 1.07 + Math.random() ** 2 * 0.42;
      dot(
        Math.cos(a) * r,
        Math.sin(a) * r,
        Math.random() - 0.5,
        1,
        Math.random() * 2.5 + 0.6,
        0.47,
      );
    }
    const core = new T.Mesh(
      new T.PlaneGeometry(2.8, 2.8),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: u,
        vertexShader: `varying vec2 v;void main(){v=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec2 v;uniform float power,listen;
      void main(){
        float scale=1.+.025*power+.025*listen;
        float r=length(v)/(${radius}*scale);
        float edge=exp(-abs(r-1.)*22.);
        float fill=1.-smoothstep(.83,1.04,r);
        gl_FragColor=vec4(mix(vec3(.28,.29,.31),vec3(1.),smoothstep(.74,1.,r)),fill*.31+edge*.55);
      }`,
      }),
    );
    core.renderOrder = -1;
    group.add(core);
    const geometry = new T.BufferGeometry();
    geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(positions, 3),
    );
    geometry.setAttribute("feature", new T.Float32BufferAttribute(data, 4));
    const dust = new T.Points(
      geometry,
      new T.ShaderMaterial({
        uniforms: u,
        transparent: true,
        depthWrite: false,
        vertexShader: `
        attribute vec4 feature;
        uniform float t,power,thought,pixel,blink,mouth,listen,rounding;
        varying float alpha,shade;
        void main(){
          vec3 p=position;
          float k=feature.x, seed=feature.w;
          float wave=sin(4.*p.y+3.*p.x+t*1.6);
          alpha=feature.z;shade=.88+.12*seed;
          if(k<1.5){
            float scatter=step(.5,k);
            p.xy*=1.+.006*wave+.025*power+.025*listen+.028*scatter*sin(seed*50.+t);
            p.xy+=scatter*.025*vec2(cos(t+seed*79.),sin(t*1.5+seed*73.));
            alpha*=.88+.12*sin(seed*77.+t*2.);
            alpha+=.35*thought*smoothstep(.88,1.,sin(atan(p.y,p.x)*3.-t*4.));
          }else if(k<2.5){
            p.y=p.y*(1.-.96*blink)*(1.+.12*listen)+.1*thought;
            p.x+=.07*thought;shade=1.;
          }else if(k<3.5){
            p.y=-.515+.095*p.x*p.x*(1.-.87*mouth)+p.y*(.019+.138*mouth)+.019*(seed-.5);
            p.x*=.224-.066*rounding;shade=1.;
          }else if(k<4.5){
            p.x+=sign(p.x)*(.012*wave+.082*power);
            p.y*=1.+.15*listen+.33*power;
          }
          float scale=1.;
          if(k>4.5){
            float band=p.y;
            float speed=(band==1.?-.33:.43)*(1.+.28*band);
            float a=p.x+speed*t;
            float tilt=band==0.?.51:(band==1.?-.16:.18);
            float radius=band==0.?1.58:1.77;
            float z=sin(a);
            p=vec3(radius*cos(a),tilt*radius*cos(a)+(.737-.085*band)*z,-z);
            float outside=smoothstep(1.06,1.21,length(p.xy));
            alpha*=outside*(.48+.52*pow(abs(cos(a)),3.));
            if(k>5.5){scale=1.25;alpha=outside*.95;}
          }
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
          gl_PointSize=max(1.,feature.y*pixel*scale);
        }`,
        fragmentShader: `
        varying float alpha,shade;
        void main(){
          float falloff=1.-smoothstep(.22,.5,length(gl_PointCoord-.5));
          gl_FragColor=vec4(vec3(shade),alpha*falloff);
        }`,
      }),
    );
    group.add(dust);
    const signal = new Float32Array(512);
    const bins = new Uint8Array(256);
    let raf = 0,
      previous = 0;
    function draw(now: number) {
      raf = requestAnimationFrame(draw);
      if (now - previous < 30 || document.hidden) return;
      const dt = Math.min(0.06, (now - previous) * 0.001);
      previous = now;
      const { state, motion } = live.current;
      const analyser = meter.current;
      if (analyser) analyser.getByteFrequencyData(bins);
      else bins.fill(0);
      let sum = 0;
      for (let i = 0; i < 23; i++) {
        const d = Math.abs(i - 11);
        const v = bins[1 + Math.floor(d * 2.4 + i * 0.28)]! / 255;
        sum += v;
        const bar = bars.current?.children[i] as HTMLElement | undefined;
        const idle =
          0.3 + 0.56 * Math.cos(i * 1.19 + (motion ? now * 0.002 : 0)) ** 2;
        const height =
          0.078 + Math.exp((-d * d) / 28) * (analyser ? 1.34 * v : idle);
        if (bar) bar.style.transform = "scaleY(" + height + ")";
      }
      u.power.value = T.MathUtils.damp(u.power.value, sum / 17, 12, dt);
      u.thought.value = T.MathUtils.damp(
        u.thought.value,
        state === "Thinking" ? 1 : 0,
        5,
        dt,
      );
      u.pixel.value = el.width / 720;
      const t = (u.t.value += motion ? dt : 0);
      const elapsed = t % 5.6;
      const blink = Math.min(Math.abs(elapsed - 2.5), Math.abs(elapsed - 5.1));
      u.blink.value = motion ? Math.exp(-blink * blink * 155) : 0;
      u.listen.value = T.MathUtils.damp(
        u.listen.value,
        state === "Listening" ? 1 : 0,
        6,
        dt,
      );
      let opening = 0;
      if (state === "Speaking") {
        if (analyser) {
          analyser.getFloatTimeDomainData(signal);
          let energy = 0;
          for (const v of signal) energy += v * v;
          opening = Math.min(1, Math.sqrt(energy / signal.length) * 8);
        } else
          opening = 0.46 + 0.24 * Math.sin(t * 17) + 0.19 * Math.sin(t * 29);
      }
      u.mouth.value = T.MathUtils.damp(
        u.mouth.value,
        motion ? opening : 0,
        opening > u.mouth.value ? 28 : 16,
        dt,
      );
      // Lower frequencies favour a rounder mouth; brighter speech widens it.
      const round =
        opening * (analyser ? Math.max(0, (bins[4]! - bins[20]!) / 190) : 0.5);
      u.rounding.value = T.MathUtils.damp(
        u.rounding.value,
        motion ? round : 0,
        12,
        dt,
      );
      group.position.y = 0.023 * Math.sin(t * 1.64);
      group.rotation.y = 0.055 * Math.sin(t * 0.89) + 0.06 * u.thought.value;
      group.rotation.z = 0.022 * Math.sin(t * 1.27) - 0.085 * u.listen.value;
      group.rotation.x = 0.04 * Math.sin(t * 1.72) + 0.027 * u.mouth.value;
      group.scale.setScalar(
        1 + 0.015 * Math.sin(t * 1.54) + 0.03 * u.listen.value,
      );
      renderer.render(scene, camera);
    }
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      resize.disconnect();
      scene.traverse((obj) => {
        if (obj instanceof T.Mesh || obj instanceof T.Points) {
          obj.geometry.dispose();
          obj.material.dispose();
        }
      });
      renderer.dispose();
    };
  }, [meter]);
  return (
    <button
      type="button"
      className="vc-voice"
      onClick={onClick}
      aria-label={state === "Ready" ? "Ask by voice" : state + " — stop"}
    >
      <canvas ref={canvas} aria-hidden="true" />
      <span className="vc-wave" ref={bars} aria-hidden="true">
        {Array.from({ length: 23 }, (_, i) => (
          <i key={i} />
        ))}
      </span>
      <span aria-live="polite">
        {state === "Ready" ? "Tap to speak" : state + "…"}
      </span>
    </button>
  );
}
