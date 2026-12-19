export const patientVertex = /* glsl */ `
attribute vec3 curvedPos;
attribute vec3 origColor;
attribute vec3 prevColor;
attribute vec3 targetColor;
attribute float featureTag;
attribute float seed;

uniform float uTime;
uniform float uCurveMix;
uniform float uColorMix;
uniform float uExpand;
uniform float uActiveFeature;
uniform float uScalePx;
uniform float uIsCapillary;

varying vec3 vColor;
varying float vHighlight;
varying float vDim;

void main() {
  float curve = smoothstep(0.0, 1.0, uCurveMix);
  vec3 p = mix(position, curvedPos, curve);

  // Organic wave during morph from flat photograph to curved 3D retina
  float transit = sin(curve * 3.141593);
  vec3 randAxis = vec3(sin(seed * 73.1), cos(seed * 51.7), sin(seed * 107.3));
  p += transit * (0.095 * randAxis + 0.055 * vec3(0.0, 0.0, cos(seed * 19.0)));

  // Subtle living motion
  float wave = uTime * 0.85 + seed * 6.283 + p.x * 2.1 + p.y * 1.7;
  p += vec3(0.0012 * sin(wave), 0.0012 * cos(wave * 1.3), 0.0018 * sin(wave * 0.9));

  float cMix = smoothstep(0.0, 1.0, uColorMix);
  vec3 col = mix(prevColor, targetColor, cMix);

  float isMatch = 1.0 - step(0.35, abs(featureTag - uActiveFeature));
  float hasActive = step(0.5, uActiveFeature);
  float expAmt = smoothstep(0.0, 1.0, uExpand);

  vHighlight = 0.0;
  vDim = 0.0;

  if (hasActive > 0.5) {
    if (isMatch > 0.5) {
      // Elevate and expand isolated retinal structure toward viewer
      float lift = (uActiveFeature > 5.5) ? 0.24 : (uActiveFeature > 1.5 && uActiveFeature < 2.5) ? 0.14 : 0.16;
      if (uActiveFeature > 0.5 && uActiveFeature < 1.5) {
        // Optic disc nerve funnel relief
        float discR = length(p.xy);
        p.z -= 0.06 * expAmt * smoothstep(0.35, 0.0, discR);
      }
      p.z += lift * expAmt;
      p.xy *= 1.0 + 0.045 * expAmt;
      vHighlight = expAmt;
    } else if (uActiveFeature > 5.5 && featureTag > 1.5 && featureTag < 2.5) {
      // Keep normal black vessels slightly elevated behind violet neovascular network
      p.z += 0.05 * expAmt;
    } else if (uIsCapillary < 0.5) {
      vDim = 0.35 * expAmt;
    }
  }

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;

  float baseSize = uScalePx * (0.78 + 0.32 * fract(seed * 37.0));
  float boost = (isMatch > 0.5 && hasActive > 0.5) ? (1.0 + 0.42 * expAmt) : 1.0;
  if (uIsCapillary > 0.5) boost *= 1.25;
  gl_PointSize = clamp(baseSize * boost * (19.5 / max(1.0, -mv.z)), 1.5, 11.0);

  vColor = col;
}
`;

export const patientFragment = /* glsl */ `
varying vec3 vColor;
varying float vHighlight;
varying float vDim;

void main() {
  vec2 uv = gl_PointCoord * 2.0 - 1.0;
  float d = dot(uv, uv);
  if (d > 1.0) discard;

  vec3 n = vec3(uv.x, -uv.y, sqrt(1.0 - d));
  float light = max(0.0, dot(n, normalize(vec3(0.32, 0.78, 0.62))));
  float lum = dot(vColor, vec3(0.299, 0.587, 0.114));

  // Preserve deep true black for dark vessel particles while shading light particles naturally
  vec3 shaded = vColor * mix(0.95, 0.84 + 0.28 * light, step(0.12, lum));
  float spec = pow(light, 14.0) * 0.12 * smoothstep(0.08, 0.35, lum);
  vec3 c = shaded + spec + vColor * (vHighlight * 0.12);
  c = mix(c, c * 0.82, vDim);

  gl_FragColor = vec4(c, 1.0);
}
`;
