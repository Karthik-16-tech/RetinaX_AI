import * as T from "three";
import { chamber, floorShader } from "./shaders/shaders";
const planeVertex =
  "varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,1.,1.);}";
const groundVertex =
  "varying vec3 wp;varying float elevation;void main(){elevation=position.y;wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}";
export function environment(world: T.Scene, u: Record<string, T.IUniform>) {
  const bg = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: u,
      vertexShader: planeVertex,
      fragmentShader: chamber,
      depthWrite: false,
      depthTest: false,
    }),
  );
  bg.renderOrder = -100;
  bg.frustumCulled = false;
  world.add(bg);
  const stage = new T.Group();
  world.add(stage);
  stage.position.y = -1.86;
  const ground = new T.Mesh(
    new T.CircleGeometry(10, 180),
    new T.ShaderMaterial({
      uniforms: { ...u, rim: { value: new T.Vector4() } },
      vertexShader: groundVertex,
      fragmentShader: floorShader,
      transparent: true,
    }),
  );
  ground.geometry.rotateX(-Math.PI / 2);
  ground.renderOrder = -4;
  stage.add(ground);
  // Each annulus has its own bevel, vertical travel and moving rim reflection.
  const tiers = [0, 0.68, 1.28, 1.96, 2.53, 3.1, 3.65]
    .slice(1)
    .map((radius, i, radii) => {
      const inner = i ? radii[i - 1]! + 0.009 : 0;
      const height = i < 2 ? 0.156 : 0.043;
      const profile = [
        new T.Vector2(radius, -0.16),
        new T.Vector2(radius, height - 0.013),
        new T.Vector2(radius - 0.004, height - 0.004),
        new T.Vector2(radius - 0.014, height),
        new T.Vector2(inner ? inner + 0.01 : 0, height),
      ];
      if (inner)
        profile.push(
          new T.Vector2(inner, height - 0.01),
          new T.Vector2(inner, -0.16),
        );
      const rim = { value: new T.Vector4(radius, height, 0, 0) };
      const mesh = new T.Mesh(
        new T.LatheGeometry(profile, 256),
        new T.ShaderMaterial({
          uniforms: { ...u, rim },
          vertexShader: groundVertex,
          fragmentShader: floorShader,
          side: T.DoubleSide,
        }),
      );
      stage.add(mesh);
      return { mesh, rim, inner, radius };
    });
  const key = new T.DirectionalLight(0xf1f6ff, 2.25);
  return { stage, tiers };
}
