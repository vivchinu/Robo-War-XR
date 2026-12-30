// One shared "uber" surface material: colour, roughness, metalness, glow and pattern all come from vertex data.
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, uv, uniform, texture, float, vec2, vec3, mix, smoothstep, step, fract, abs, max, normalWorld, cameraViewMatrix, sin, dot, atan, length, select, varying, normalMap,
  positionGeometry, normalGeometry, positionWorld, normalize, cameraPosition,
} from 'three/tsl';
import * as TSLX from 'three/tsl';

export const U = {
  time: uniform(0),        // game time, slows down in slow motion
  portal: uniform(1),      // portal power 0..1+
  // Two moving lights shared by every surface: [0] flashes (impacts, muzzle, explosions), [1] held energy (charge, beam).
  fxPos: [uniform(new THREE.Vector3(0, -50, 0)), uniform(new THREE.Vector3(0, -50, 0))],
  fxCol: [uniform(new THREE.Vector3()), uniform(new THREE.Vector3())],
  lamps: uniform(0),       // the player's headlamps, 0..1
};

/** The player's headlamps: one soft beam from the robot's shoulders toward the gate. */
export const headlamps = (P = positionWorld, N = normalWorld) => {
  const d = P.sub(vec3(0, 3.6, -0.6)), r2 = dot(d, d), n = d.div(r2.sqrt()), beam = smoothstep(0.8, 0.97, dot(n, vec3(0, -0.13, -0.99))).mul(smoothstep(4, 40, r2)); // starts beyond the robot's own fists
  return vec3(1, 0.93, 0.78).mul(U.lamps.mul(beam).mul(max(dot(N, n).negate(), 0)).mul(3.4)).div(r2.mul(0.012).add(1));
};

/** Light from both effect lights on a surface. `wrap` softens the falloff so flat panels still catch it. */
export const fxLight = (P = positionWorld, N = normalWorld, wrap = 0.35) => [0, 1].map((i) => {
  const d = U.fxPos[i].sub(P), r2 = dot(d, d), nl = dot(N, d.div(r2.sqrt().add(1e-4))).add(wrap).div(1 + wrap).max(0);
  return U.fxCol[i].mul(nl).div(r2.mul(0.35).add(1));
}).reduce((a, b) => a.add(b), headlamps(P, N));

export function createUber(detailTex, {
  instancedPaint = false, mirror = false, wet = 0.6, detailScale = 0.42, flash = null, heat = null, glow = null, side = THREE.FrontSide, maps = null, light = null, tags = null, lift = null, soft = false, shade = 0.5, fx = true,
} = {}) { // light: (light map sample) => lamp light on the surface. tags: brightness of each switchable light, picked by the vertex. lift: extra shine for each bone, to show what a hand can take hold of. soft: leather, rubber and cloth (anything rough) keep their colour instead of chipping like paint
  const m = new THREE.MeshStandardNodeMaterial({ side });
  // Loaded models use uv for their own textures, so the metre-scaled uv is projected from the shape instead.
  const an = abs(normalGeometry), P = positionGeometry.mul(maps?.uvScale ?? 1);
  const UV = maps ? varying(vec2(select(an.x.greaterThan(max(an.y, an.z)), P.z, P.x), select(an.y.greaterThan(max(an.x, an.z)), P.z, P.y))) : uv();
  const vc = attribute('color', 'vec4'), am = attribute('aMat', 'vec4'), lm = light ? texture(maps.light, uv()).toVar() : null, ao = light ? lm.w : vc.w;
  const base = maps?.color ? vc.xyz.mul(texture(maps.color, uv()).rgb) : vc.xyz;
  const orm = maps?.orm ? texture(maps.orm, uv()).toVar() : null;
  const det = texture(detailTex, UV.mul(detailScale)).toVar();
  const pat = tags ? float(0) : am.w, u = UV.x, v = UV.y;
  // Battle damage spreads as health drops: scorched patches with a thin ember edge.
  const hurt = heat ? det.y.mul(0.7).add(det.x.mul(0.45)).toVar() : null, burnAt = heat ? float(1.04).sub(heat.mul(0.4)) : null;
  const burn = heat ? smoothstep(burnAt, burnAt.add(0.05), hurt).mul(step(0.02, heat)) : null;
  const is = (id) => step(abs(pat.sub(id)), 0.1);
  // Eye: hot pupil, spinning iris blades, a dark gap and a bright rim. The part's uv runs -1..1 across the lens.
  const er = length(vec2(u, v)), blades = step(0.5, fract(atan(u, v).mul(1.4324).add(er.mul(1.6)).add(U.time.mul(0.12))));
  const iris = smoothstep(0.3, 0.12, er).mul(2.4).add(smoothstep(0.24, 0.3, er).mul(smoothstep(0.64, 0.58, er)).mul(blades.mul(0.65).add(0.25))).add(smoothstep(0.76, 0.8, er).mul(smoothstep(0.93, 0.88, er)).mul(0.9)).add(0.03);
  const eyeK = mix(float(1), iris, is(6));

  const albedo = Fn(() => {
    const c = vec3(base).toVar();
    if (instancedPaint) c.assign(mix(c, attribute('iColor', 'vec4').xyz, is(9)));
    c.assign(mix(c, vec3(0.012, 0.012, 0.014), is(1).mul(step(0.5, fract(u.add(v).mul(3.2))))));
    c.mulAssign(float(1).sub(is(2).mul(step(0.45, fract(v.mul(11)))).mul(0.86)));
    const line = max(step(0.965, fract(u.mul(1.9))), step(0.965, fract(v.mul(1.9))));
    c.mulAssign(float(1).sub(is(3).mul(line).mul(0.65)));
    c.mulAssign(float(1).sub(is(4).mul(smoothstep(0.2, 0.5, abs(fract(u.mul(2.4)).sub(0.5)))).mul(0.5)));
    c.mulAssign(mix(float(1), float(0.05), is(6)));
    // Paint chips down to bare steel, then grime on top.
    const chip = smoothstep(0.72, 0.84, det.y).mul(float(1).sub(step(0.5, am.z))).mul(soft ? step(am.x, 0.59) : 1);
    c.assign(mix(c, vec3(0.3, 0.29, 0.28), chip.mul(0.38)));
    c.mulAssign(mix(float(0.62), float(1.12), det.x));
    if (heat) c.mulAssign(float(1).sub(burn.mul(0.88)));
    return c;
  })();
  m.colorNode = albedo.mul(mix(float(shade), float(1), ao)); // occlusion also dims direct light, which casts no shadows of its own

  const upward = smoothstep(0.35, 0.9, mirror ? normalWorld.y.negate() : normalWorld.y);
  m.roughnessNode = mix((orm ? orm.y : am.x).mul(mix(float(0.75), float(1.25), det.x)), float(0.12), upward.mul(smoothstep(0.35, 0.65, det.z)).mul(wet)).clamp(0.05, 1);
  m.metalnessNode = orm ? orm.z : am.y;
  m.aoNode = orm ? ao.mul(orm.x) : ao;

  let em = vc.xyz.mul(am.z).mul(2.8).mul(eyeK).mul(float(1).sub(is(5).mul(step(0.35, fract(u.mul(5)))).mul(0.95)));
  if (maps?.glow) em = em.add(texture(maps.glow, uv()).rgb.mul(maps.glowPower ?? 3));
  if (glow) em = em.mul(glow);
  if (tags) em = em.mul(varying(tags.element(am.w.add(0.5).toInt())));
  if (light) em = em.add(albedo.mul(light(lm)));
  if (lift) em = em.add(vc.xyz.mul(0.7).add(vec3(0.05, 0.13, 0.17)).mul(varying(lift.element(attribute('skinIndex', 'uvec4').x))).mul(sin(U.time.mul(8)).mul(0.2).add(0.8)));
  if (fx) em = em.add(m.colorNode.mul(0.85).add(0.012).mul(mirror ? fxLight(positionWorld.mul(vec3(1, -1, 1)), normalWorld.mul(vec3(1, -1, 1))) : fxLight()));
  if (heat) em = em.add(vec3(3.4, 0.62, 0.06).mul(burn.mul(float(1).sub(burn)).mul(4).pow(1.5)).mul(sin(U.time.mul(7).add(det.z.mul(20))).mul(0.3).add(0.7)));
  if (instancedPaint) { // cyan rim on the car the player is about to grab
    const rim = float(1).sub(abs(dot(TSLX.normalView, TSLX.positionViewDirection))).pow(2).mul(1.6).add(0.12);
    em = em.add(vec3(0.1, 0.75, 1).mul(attribute('iColor', 'vec4').w).mul(rim).mul(sin(U.time.mul(10)).mul(0.25).add(0.75)));
  }
  if (flash) em = em.add(flash.mul(float(1).sub(abs(dot(normalize(cameraPosition.sub(positionWorld)), normalWorld))).pow(2.5).mul(3).add(0.12))); // a hit lights the outline, not the whole body
  m.emissiveNode = em;

  if (mirror) m.normalNode = cameraViewMatrix.transformDirection(normalWorld.mul(vec3(1, -1, 1)));
  else if (maps?.normal) m.normalNode = normalMap(texture(maps.normal, uv()), vec2(maps.normalScale ?? 1));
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

