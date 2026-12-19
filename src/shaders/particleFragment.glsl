varying float vAlpha;
varying vec3 vColor;
varying float vSquare;
uniform vec3 uNavClearance;

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float a;
  if (vSquare > 0.5) {
    a = 1.0 - smoothstep(0.38, 0.5, max(abs(uv.x), abs(uv.y)));
  } else {
    a = 1.0 - smoothstep(0.3, 0.5, length(uv));
  }
  a *= vAlpha;
  if (uNavClearance.y >= 0.0) {
    a *= smoothstep(0.0, uNavClearance.z, uNavClearance.y - gl_FragCoord.y);
  }
  if (a < 0.02) discard;
  gl_FragColor = vec4(vColor, a);
}
