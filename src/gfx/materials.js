// One shared "uber" surface material: colour, roughness, metalness, glow and pattern all come from vertex data.
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, uv, uniform, texture, float, vec3, mix, smoothstep, step, fract, abs, max, normalWorld, cameraViewMatrix, sin, dot,
} from 'three/tsl';
import * as TSLX from 'three/tsl';

export const U = {
  time: uniform(0),        // game time, slows down in slow motion
  portal: uniform(1),      // portal power 0..1+
};

export function createUber(detailTex, {
  instancedPaint = false, mirror = false, wet = 0.6, detailScale = 0.42, flash = null, heat = null, glow = null, side = THREE.FrontSide,
} = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ side });
  const base = attribute('color', 'vec3'), am = attribute('aMat', 'vec4');
  const det = texture(detailTex, uv().mul(detailScale)).toVar();
  const pat = am.w, u = uv().x, v = uv().y;
  // Battle damage spreads as health drops: scorched patches with a thin ember edge.
  const hurt = heat ? det.y.mul(0.7).add(det.x.mul(0.45)).toVar() : null, burnAt = heat ? float(1.04).sub(heat.mul(0.4)) : null;
  const burn = heat ? smoothstep(burnAt, burnAt.add(0.05), hurt).mul(step(0.02, heat)) : null;
  const is = (id) => step(abs(pat.sub(id)), 0.1);

  m.colorNode = Fn(() => {
    const c = vec3(base).toVar();
    if (instancedPaint) c.assign(mix(c, attribute('iColor', 'vec4').xyz, is(9)));
    c.assign(mix(c, vec3(0.012, 0.012, 0.014), is(1).mul(step(0.5, fract(u.add(v).mul(3.2))))));
    c.mulAssign(float(1).sub(is(2).mul(step(0.45, fract(v.mul(11)))).mul(0.86)));
    const line = max(step(0.965, fract(u.mul(1.9))), step(0.965, fract(v.mul(1.9))));
    c.mulAssign(float(1).sub(is(3).mul(line).mul(0.65)));
    c.mulAssign(float(1).sub(is(4).mul(smoothstep(0.2, 0.5, abs(fract(u.mul(2.4)).sub(0.5)))).mul(0.5)));
    // Paint chips down to bare steel, then grime on top.
    const chip = smoothstep(0.72, 0.84, det.y).mul(float(1).sub(step(0.5, am.z)));
    c.assign(mix(c, vec3(0.3, 0.29, 0.28), chip.mul(0.38)));
    c.mulAssign(mix(float(0.62), float(1.12), det.x));
    if (heat) c.mulAssign(float(1).sub(burn.mul(0.88)));
    return c;
  })();

  const upward = smoothstep(0.35, 0.9, mirror ? normalWorld.y.negate() : normalWorld.y);
  m.roughnessNode = mix(am.x.mul(mix(float(0.75), float(1.25), det.x)), float(0.12), upward.mul(smoothstep(0.35, 0.65, det.z)).mul(wet)).clamp(0.05, 1);
  m.metalnessNode = am.y;

  let em = base.mul(am.z).mul(2.8).mul(float(1).sub(is(5).mul(step(0.35, fract(u.mul(5)))).mul(0.95)));
  if (glow) em = em.mul(glow);
  if (heat) em = em.add(vec3(3.4, 0.62, 0.06).mul(burn.mul(float(1).sub(burn)).mul(4).pow(1.5)).mul(sin(U.time.mul(7).add(det.z.mul(20))).mul(0.3).add(0.7)));
  if (instancedPaint) { // cyan rim on the car the player is about to grab
    const rim = float(1).sub(abs(dot(TSLX.normalView, TSLX.positionViewDirection))).pow(2).mul(1.6).add(0.12);
    em = em.add(vec3(0.1, 0.75, 1).mul(attribute('iColor', 'vec4').w).mul(rim).mul(sin(U.time.mul(10)).mul(0.25).add(0.75)));
  }
  if (flash) em = em.add(flash);
  m.emissiveNode = em;

  if (mirror) m.normalNode = cameraViewMatrix.transformDirection(normalWorld.mul(vec3(1, -1, 1)));
  return m;
}

/** Cyan scan-line hologram for guide hands and the mini robot. */
export function createHologram({ color = new THREE.Color(0.25, 0.85, 1), opacity = 0.55, lines = 260 } = {}) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const uCol = uniform(color), uOp = uniform(opacity);
  const { normalView, positionViewDirection, positionWorld } = TSLX;
  const rim = float(1).sub(abs(dot(normalView, positionViewDirection))).pow(1.6);
  const scan = sin(positionWorld.y.mul(lines).sub(U.time.mul(6))).mul(0.2).add(0.8);
  m.colorNode = uCol.mul(rim.mul(1.5).add(0.2)).mul(scan);
  m.opacityNode = uOp.mul(rim.mul(0.85).add(0.2));
  m.userData = { color: uCol, opacity: uOp };
  return m;
}

