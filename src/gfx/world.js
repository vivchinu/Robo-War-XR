// The shipyard: storm sky, wet asphalt with true planar reflections, containers, cranes, the gate, rain and lights.
import * as THREE from 'three/webgpu';
import {
  Fn, texture, uniform, float, vec2, vec3, vec4, mix, smoothstep, step, abs, fract, sin, cos, atan, length, max, min, pow, exp, dot, reflect, normalize, cross, clamp, floor,
  positionWorld, positionLocal, cameraPosition, cameraViewMatrix, attribute, uv, equirectUV, mod,
} from 'three/tsl';
import { Builder, PATTERN as P, cyl } from './builder.js';
import { rng } from './textures.js';
import { U, fxLight } from './materials.js';

export const SUN_DIR = new THREE.Vector3(-0.45, 0.62, -0.64).normalize();
export const GATE = { z: -44, y: 7.4, r: 5.6 };
const FOG = new THREE.Color(0.25, 0.3, 0.345);

/** Returns a function that adds one shipping container in a random paint colour. */
function containers(b, r) {
  const cc = [0x7a2a1c, 0x1f4f6b, 0x9a6a16, 0x2f5d3f, 0x6a6f73, 0x8a3b14, 0x23364f];
  return (x, y, z, yaw) => {
    const c = cc[(r() * cc.length) | 0];
    b.group([x, y + 1.3, z], [0, yaw, 0], [1, 1, 1], () => {
      b.box([2.44, 2.5, 6.06], [0, 0, 0], { color: c, rough: 0.6, metal: 0.25, pattern: P.CORRUGATED, bevel: 0.03 });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box([0.16, 2.6, 0.16], [sx * 1.18, 0, sz * 2.98], { color: c, rough: 0.6, metal: 0.3, bevel: 0 });
      for (const sy of [-1, 1]) for (const sx of [-1, 1]) b.box([0.14, 0.14, 6.1], [sx * 1.18, sy * 1.24, 0], { color: c, rough: 0.6, metal: 0.3, bevel: 0 });
    });
  };
}
/** A floodlight mast. s: which side of the yard it stands on; the lamps face the middle. */
const mast = (b, x, z, s) => {
  const steel = { color: 0x23272c, rough: 0.6, metal: 0.5 };
  b.beam([x, 0, z], [x, 9.6, z], 0.22, steel); b.box([0.8, 0.7, 0.8], [x, 0.35, z], { color: 0x5c6063, rough: 0.9, metal: 0, pattern: P.HAZARD }); b.box([0.2, 1.1, 2.3], [x - s * 0.15, 9.8, z], steel);
  for (let i = 0; i < 4; i++) b.box([0.12, 0.42, 0.42], [x - s * 0.3, 9.55 + (i % 2) * 0.52, z - 0.75 + ((i / 2) | 0) * 1.0 + (i % 2) * 0.24], { color: 0xeaf4ff, emissive: 1.6 });
};
/** The half of the yard behind the pilot. Only cinematics look this way, so it is its own mesh and gets culled in play. */
function rearYardGeometry() {
  const b = new Builder(), r = rng(23), container = containers(b, r), wall = { color: 0x363d43, rough: 0.85, metal: 0.2, pattern: P.CORRUGATED }, yellow = { color: 0xc07a10, rough: 0.55, metal: 0.35 };
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) { const h = 1 + ((r() * 3.2) | 0); for (let k = 0; k < h; k++) container(s * (18.5 + r() * 0.3), k * 2.62, 3.4 + i * 6.6, r() * 0.04); }
    b.box([9, 9, 46], [s * 34, 4.5, 27], wall); mast(b, s * 12.2, 13, s);
    for (let i = 0; i < 4; i++) { const h = 1 + ((r() * 2.6) | 0); for (let k = 0; k < h; k++) container(s * (4.2 + i * 3.1), k * 2.62, 33 + r() * 0.8, r() * 0.05); }
  }
  // Dry-dock hall across the far end, with its big door standing open a crack
  b.box([54, 15, 14], [0, 7.5, 50], wall); b.box([56, 1.1, 15], [0, 15.3, 50], { color: 0x23272c, rough: 0.6, metal: 0.4 }); b.box([44, 1.5, 0.2], [0, 12.4, 42.9], { color: 0xffc36a, emissive: 0.28, pattern: P.WINDOWS });
  for (const s of [-1, 1]) { b.box([6.4, 10.4, 0.5], [s * 3.6, 5.2, 42.7], { color: 0x6a2a18, rough: 0.7, metal: 0.25, pattern: P.CORRUGATED }); b.box([0.7, 11.4, 0.9], [s * 7.3, 5.7, 42.6], { ...yellow, pattern: P.HAZARD }); }
  b.box([0.6, 10.2, 0.2], [0, 5.1, 42.9], { color: 0xffd9a0, emissive: 1.1 }); b.box([15.4, 0.8, 0.9], [0, 11.3, 42.6], { ...yellow, pattern: P.HAZARD });
  for (let i = 0; i < 12; i++) { const a = Math.PI * (0.03 + (i / 11) * 0.94), R = 118 + r() * 24, h = 8 + r() * 12; b.add(new THREE.ConeGeometry(22 + r() * 12, h, 6, 1), { color: 0x1a2622, rough: 1, metal: 0, pos: [Math.cos(a) * R, h / 2 - 1, Math.sin(a) * R] }); }
  return b;
}

function shipyardGeometry() {
  const b = new Builder(), r = rng(7);
  const steelY = { color: 0xc07a10, rough: 0.55, metal: 0.35 }, steelD = { color: 0x23272c, rough: 0.6, metal: 0.5 }, conc = { color: 0x5c6063, rough: 0.9, metal: 0 };
  const rust = { color: 0x6d3a22, rough: 0.85, metal: 0.2 }, orange = { color: 0xff7a18, emissive: 0.8 };

  const container = containers(b, r);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) { const h = 1 + ((r() * 3.4) | 0); for (let k = 0; k < h; k++) container(s * (18.5 + r() * 0.3), k * 2.62, -4 - i * 6.6, r() * 0.04); }
    for (let i = 0; i < 5; i++) { const h = 1 + ((r() * 4.2) | 0); for (let k = 0; k < h; k++) container(s * (23 + r() * 0.3), k * 2.62, -9 - i * 6.6, 0); }
    container(s * 14.4, 0, -33, s * 0.5); container(s * 14.8, 2.62, -33.4, s * 0.35);
  }

  // Overhead gantry bridge between player and gate
  const truss = (x0, x1, y, z, w, h) => {
    for (const dz of [-w, w]) { b.beam([x0, y, z + dz], [x1, y, z + dz], 0.34, steelD); b.beam([x0, y + h, z + dz], [x1, y + h, z + dz], 0.26, steelD); const n = Math.round(Math.abs(x1 - x0) / h); for (let i = 0; i < n; i++) { const a = x0 + ((x1 - x0) * i) / n, c = x0 + ((x1 - x0) * (i + 1)) / n; b.beam([a, i % 2 ? y : y + h, z + dz], [c, i % 2 ? y + h : y, z + dz], 0.14, steelD); } }
  };
  truss(-17, 17, 15.4, -25, 1.1, 1.9);
  b.box([34, 0.5, 2.1], [0, 15.2, -25], { ...steelY, pattern: P.HAZARD });
  for (const s of [-1, 1]) {
    for (const dz of [-1.6, 1.6]) b.beam([s * 16.4, 0, -25 + dz * 1.7], [s * 15.9, 15.4, -25 + dz * 0.6], 0.6, { ...steelY, bevel: 0.04 });
    for (let k = 1; k < 5; k++) b.beam([s * 16.3, k * 3, -27.3 + k * 0.3], [s * 16.3, k * 3 + 1.4, -22.8 - k * 0.3], 0.2, steelY);
    b.box([1.6, 0.8, 6.4], [s * 16.5, 0.4, -25], { ...steelY, pattern: P.HAZARD });
  }
  b.box([2.2, 1.2, 2.6], [6.5, 14.4, -25], steelY); // trolley with hook
  b.rod([6.2, 13.8, -25], [6.2, 9.6, -25], 0.04, steelD); b.rod([6.8, 13.8, -25], [6.8, 9.6, -25], 0.04, steelD);
  b.box([0.95, 0.9, 0.6], [6.5, 9.3, -25], { ...steelY, bevel: 0.08 }); b.box([0.22, 0.8, 0.22], [6.5, 8.5, -25], steelD);

  // Lattice tower cranes
  const tower = (x, z, h, yaw, jib) => b.group([x, 0, z], [0, yaw, 0], [1, 1, 1], () => {
    const w = 0.95, n = Math.round(h / 2.4);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.beam([sx * w, 0, sz * w], [sx * w, h, sz * w], 0.2, steelY);
    for (let i = 0; i < n; i++) { const y0 = (h * i) / n, y1 = (h * (i + 1)) / n, f = i % 2 ? 1 : -1; for (const s of [-1, 1]) { b.beam([-w * f, y0, s * w], [w * f, y1, s * w], 0.1, steelY); b.beam([s * w, y0, -w * f], [s * w, y1, w * f], 0.1, steelY); } }
    b.box([2.6, 1.0, 2.6], [0, h + 0.4, 0], steelD); b.box([1.5, 1.7, 1.6], [1.9, h + 0.9, 0], { ...steelY, bevel: 0.08 }); b.box([1.4, 0.8, 0.05], [1.9, h + 1.2, -0.82], { color: 0x0a1016, rough: 0.1, metal: 0.6 });
    for (const s of [-0.7, 0.7]) b.beam([s, h + 1, 8], [s, h + 1, -jib], 0.2, steelY);
    b.beam([0, h + 2.5, 4], [0, h + 2.5, -jib + 2], 0.2, steelY);
    const m = Math.round((jib + 4) / 2.2); for (let i = 0; i < m; i++) { const z0 = 4 - ((jib + 2) * i) / m, z1 = 4 - ((jib + 2) * (i + 1)) / m; b.beam([-0.7, h + 1, z0], [0, h + 2.5, z1], 0.09, steelY); b.beam([0.7, h + 1, z0], [0, h + 2.5, z1], 0.09, steelY); }
    b.beam([0, h + 1, 0], [0, h + 6, 0], 0.3, steelY); b.beam([0, h + 6, 0], [0, h + 2.5, -jib * 0.7], 0.07, steelD); b.beam([0, h + 6, 0], [0, h + 1.2, 7.6], 0.07, steelD);
    b.box([2.2, 1.6, 1.8], [0, h + 0.7, 7.4], conc);
    b.rod([0, h + 1, -jib * 0.62], [0, h - 7, -jib * 0.62], 0.05, steelD); b.box([0.8, 0.9, 0.5], [0, h - 7.3, -jib * 0.62], { ...steelY, bevel: 0.06 });
  });
  tower(-13.5, -38, 23, -0.5, 22); tower(27, -44, 28, 0.75, 26); tower(-31, -14, 25, -1.2, 24);

  // Gate housing: frame, hazard pillars, cables, machinery
  const gz = GATE.z;
  for (const s of [-1, 1]) {
    b.box([2.6, 15.4, 3.0], [s * 7.6, 7.7, gz - 0.4], { ...steelD, bevel: 0.16, pattern: P.PANEL });
    b.box([1.0, 13, 0.3], [s * 6.9, 7, gz + 1.15], { ...steelY, bevel: 0.05 });
    for (let k = 0; k < 7; k++) b.box([0.55, 0.42, 0.14], [s * 6.9, 2 + k * 1.7, gz + 1.34], orange);
    b.box([2.9, 1.1, 3.6], [s * 7.6, 0.55, gz], { ...steelY, pattern: P.HAZARD, bevel: 0.08 });
    for (let k = 0; k < 4; k++) b.rod([s * (9.2 + k * 0.4), 0, gz + 0.5], [s * (8.4 + k * 0.1), 13.5 - k * 0.8, gz + 0.8], 0.11, steelD);
    b.box([2.2, 3, 2.6], [s * 11.6, 1.5, gz + 1], { ...rust, pattern: P.VENT, bevel: 0.08 });
    b.cyl(0.9, 3.4, [s * 13.9, 1.7, gz + 2], { ...rust, seg: 14 });
  }
  b.box([18.4, 2.4, 3.2], [0, 15.6, gz - 0.4], { ...steelD, bevel: 0.16, pattern: P.PANEL });
  b.box([12, 0.5, 0.3], [0, 14.7, gz + 1.25], { ...steelY, pattern: P.HAZARD });
  b.box([15.2, 15, 0.4], [0, 7.5, gz - 1.6], { color: 0x0c0e11, rough: 0.8, metal: 0.4 });
  for (let i = 0; i < 28; i++) { // segmented ring
    const a = (i / 28) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), R = GATE.r + 0.55;
    b.box([1.0, 0.75, 0.9], [c * R, GATE.y + s * R, gz], { ...(i % 4 === 0 ? steelY : steelD), rot: [0, 0, a + Math.PI / 2], bevel: 0.07 });
    if (i % 2) b.box([0.5, 0.12, 0.1], [c * (R - 0.02), GATE.y + s * (R - 0.02), gz + 0.48], { ...orange, rot: [0, 0, a + Math.PI / 2] });
  }

  // Warehouses, chimneys, hills
  for (const s of [-1, 1]) {
    b.box([26, 11, 9], [s * 25, 5.5, -62], { color: 0x3b4248, rough: 0.8, metal: 0.2, pattern: P.CORRUGATED });
    b.box([20, 1.1, 0.2], [s * 25, 8.4, -57.4], { color: 0xffc36a, emissive: 0.25, pattern: P.WINDOWS });
    b.box([9, 9, 60], [s * 34, 4.5, -26], { color: 0x32393f, rough: 0.85, metal: 0.2, pattern: P.CORRUGATED });
    for (let k = 0; k < 3; k++) { const h = 24 + k * 5; b.add(cyl(1.0, h, 12, { r2: 0.75, bevel: 0.05 }), { ...conc, pos: [s * (15 + k * 3.6), h / 2, -74 - k * 2] }); b.cyl(0.92, 1.6, [s * (15 + k * 3.6), h - 3, -74 - k * 2], { color: 0x8c2a1c, rough: 0.8, seg: 12 }); }
  }
  for (let i = 0; i < 20; i++) { const a = -Math.PI * 0.98 + (i / 19) * Math.PI * 0.96, R = 118 + r() * 24, h = 8 + r() * 12; b.add(new THREE.ConeGeometry(22 + r() * 12, h, 6, 1), { color: 0x1a2622, rough: 1, metal: 0, pos: [Math.cos(a) * R, h / 2 - 1, Math.sin(a) * R] }); }

  // Light masts, barriers, drums, tyres, crates
  for (const [x, z] of [[-12.2, -6], [12.2, -6], [-12.2, -21], [12.2, -21]]) mast(b, x, z, Math.sign(x));
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) b.box([0.62, 0.95, 2.5], [s * 13.6, 0.47, 1 - i * 2.75], { ...(i % 3 === 0 ? { ...steelY, pattern: P.HAZARD } : conc), top: [0.45, 1, 0, 0], bevel: 0.05 });
  for (let i = 0; i < 16; i++) { const s = i % 2 ? 1 : -1; b.add(cyl(0.3, 0.9, 12), { color: [0x9a2417, 0x1d4a78, 0xb37a12][i % 3], rough: 0.5, metal: 0.3, pos: [s * (11.4 + r() * 1.6), 0.45, -14 - r() * 12] }); }
  for (let i = 0; i < 8; i++) { const s = i % 2 ? 1 : -1; b.box([1.2, 1.1, 1.2], [s * (11 + r() * 2), 0.55, -27 - r() * 8], { color: 0x5b4a33, rough: 0.9, metal: 0, pattern: P.PANEL, rot: [0, r(), 0] }); }
  return b;
}

function quad(count, attrs) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [k, [arr, n]] of Object.entries(attrs)) g.setAttribute(k, new THREE.InstancedBufferAttribute(arr, n));
  g.instanceCount = count;
  return g;
}
export { quad };

export function createWorld(scene, { detail, asphalt, sky, env, uber, uberMirror }) {
  const root = new THREE.Group();
  scene.add(root);
  scene.environment = env;
  scene.environmentIntensity = 0.8;
  scene.fog = new THREE.FogExp2(FOG, 0.0105);

  const sun = new THREE.DirectionalLight(0xdfeaf5, 2.3); sun.position.copy(SUN_DIR).multiplyScalar(50);
  const back = new THREE.DirectionalLight(0xff7a26, 2.2); back.position.set(0, 6, -40); // warm rim light from the gate
  root.add(sun, back);

  // Sky dome (also covers the mirrored world below the ground plane)
  const skyMat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  skyMat.colorNode = Fn(() => { const d = normalize(positionLocal).toVar(); return texture(sky, equirectUV(vec3(d.x, abs(d.y), d.z))).rgb.mul(vec3(0.62, 0.69, 0.78)); })();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 20), skyMat);
  dome.renderOrder = -30; dome.frustumCulled = false; root.add(dome);

  const yard = shipyardGeometry(), geo = yard.build();
  for (const g of [geo, rearYardGeometry().build()]) { const mir = new THREE.Mesh(g, uberMirror); mir.scale.y = -1; mir.renderOrder = -20; root.add(new THREE.Mesh(g, uber), mir); }

  // ---- the gate's energy disc
  const gateMat = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
  const gateColor = Fn(() => {
    const p = positionLocal.xy.div(GATE.r).toVar(), r = length(p).toVar(), a = atan(p.y, p.x).toVar(), t = U.time;
    const ring = (at, w) => smoothstep(w, 0, abs(r.sub(at)));
    const spokes = (n, sp, k) => pow(abs(sin(a.mul(n).add(t.mul(sp)).add(sin(r.mul(16).sub(t.mul(2))).mul(k)))), 10);
    const glyph = step(0.5, fract(a.mul(5.729).add(t.mul(0.12)))).mul(ring(0.88, 0.035));
    const petals = spokes(12, 0.35, 0.35).mul(smoothstep(0.18, 0.4, r)).mul(smoothstep(0.84, 0.6, r));
    const petals2 = spokes(8, -0.55, 0.6).mul(smoothstep(0.1, 0.25, r)).mul(smoothstep(0.62, 0.4, r));
    const lines = ring(0.97, 0.02).add(ring(0.8, 0.015)).add(ring(0.62, 0.02)).add(ring(0.38, 0.02)).add(glyph).add(petals).add(petals2.mul(0.8));
    const core = exp(r.mul(r).mul(-34)).mul(1.7).add(exp(r.mul(-3.4)).mul(0.34));
    const pulse = sin(t.mul(2.4)).mul(0.12).add(0.95);
    return vec3(1.0, 0.17, 0.012).mul(mix(float(0.62), float(0.2), r)).add(vec3(1.9, 0.62, 0.07).mul(lines)).add(vec3(2.6, 1.25, 0.3).mul(core)).mul(pulse).mul(U.portal);
  });
  gateMat.colorNode = gateColor();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(GATE.r + 0.2, 48), gateMat);
  disc.position.set(0, GATE.y, GATE.z + 0.1);
  const discM = disc.clone(); discM.position.y = -GATE.y; discM.scale.y = -1; discM.renderOrder = -19;
  root.add(disc, discM);

  // ---- ground
  const gm = new THREE.MeshStandardNodeMaterial({ transparent: true, metalness: 0 });
  const gp = positionWorld.xz;
  const near = texture(asphalt, gp.mul(0.36)).toVar(), far = texture(asphalt, gp.mul(0.023).add(0.37)).toVar();
  const puddle = smoothstep(0.5, 0.6, far.z.mul(0.8).add(near.z.mul(0.2))).toVar();
  const nrm = vec3(near.x.sub(0.5).mul(2), 0, near.y.sub(0.5).mul(2)).mul(mix(float(0.3), float(0.02), puddle));
  // Raindrop rings: one drop per cell, random place and time
  const ripple = Fn(() => {
    const g = gp.mul(1.7), cell = floor(g).toVar(), h = fract(sin(dot(cell, vec2(127.1, 311.7))).mul(43758.5)).toVar(), h2 = fract(h.mul(57.3));
    const age = fract(U.time.mul(1.1).add(h)), d = length(fract(g).sub(vec2(h.mul(0.5).add(0.25), h2.mul(0.5).add(0.25))));
    return smoothstep(0.045, 0, abs(d.sub(age.mul(0.24)))).mul(float(1).sub(age)).mul(0.07).mul(puddle);
  })();
  const worldN = normalize(vec3(nrm.x.add(ripple), 1, nrm.z.add(ripple)));
  gm.normalNode = cameraViewMatrix.transformDirection(worldN);
  const line = (d, w) => smoothstep(float(w).add(0.035), float(w), abs(d));
  const markings = Fn(() => {
    const x = gp.x, z = gp.y, wear = smoothstep(0.32, 0.5, near.w.mul(0.7).add(far.w.mul(0.45)));
    const lane = line(abs(x).sub(4.1), 0.07).mul(step(z, 3)).mul(step(-41, z));
    const bays = line(mod(z.add(100), 5.4).sub(2.7), 0.055).mul(step(6.0, abs(x))).mul(step(abs(x), 12.4));
    const ringD = length(vec2(x, z.add(5)));
    const arena = line(ringD.sub(3.6), 0.05).add(line(ringD.sub(3.85), 0.03)).mul(step(0.22, fract(atan(x, z.add(5)).mul(3.82))));
    return vec2(max(lane, arena), bays).mul(wear);
  })();
  const albedo = mix(vec3(0.036, 0.039, 0.044).mul(near.w.mul(1.3).add(0.3)), vec3(0.012, 0.014, 0.017), puddle.mul(0.85));
  gm.colorNode = mix(mix(albedo, vec3(0.62, 0.36, 0.03), markings.x.mul(0.8)), vec3(0.5, 0.52, 0.53), markings.y.mul(0.6));
  gm.roughnessNode = mix(near.w.mul(0.34).add(0.4), float(0.07), puddle);
  const view = normalize(positionWorld.sub(cameraPosition)).toVar();
  const fres = pow(float(1).sub(clamp(view.y.negate(), 0, 1)), 4);
  const refl = clamp(mix(float(0.08), float(0.4), puddle).add(fres.mul(mix(float(0.3), float(0.5), puddle))), 0, 0.9);
  gm.opacityNode = float(1).sub(refl);
  // Long broken streak from the gate, computed analytically in the asphalt's bumps
  const rd = reflect(view, normalize(vec3(nrm.x.mul(0.55), 1, nrm.z.mul(0.55))));
  const tHit = float(GATE.z).sub(positionWorld.z).div(min(rd.z, -0.02));
  const hx = positionWorld.x.add(rd.x.mul(tHit)), hy = rd.y.mul(tHit).sub(GATE.y);
  const streak = exp(hx.mul(hx).mul(-0.028).sub(hy.mul(hy).mul(0.012))).mul(step(GATE.z, positionWorld.z));
  // Effect lights: a soft pool on the asphalt plus a stretched highlight in the wet
  const wetGlint = [0, 1].map((i) => { const d = U.fxPos[i].sub(positionWorld), L = normalize(d); return U.fxCol[i].mul(pow(max(dot(rd, L), 0), mix(float(26), float(160), puddle))).div(dot(d, d).mul(0.02).add(1)); }).reduce((a, b) => a.add(b));
  const blast = fxLight(positionWorld, vec3(0, 1, 0), 0.1).mul(albedo.mul(1.3).add(0.008)).add(wetGlint.mul(mix(float(0.05), float(0.22), puddle)));
  gm.emissiveNode = vec3(1.0, 0.33, 0.06).mul(streak).mul(mix(float(0.42), float(0.1), puddle)).mul(U.portal).add(blast);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(150, 48).rotateX(-Math.PI / 2), gm);
  ground.renderOrder = -10; root.add(ground);

  // ---- soft contact shadows (overcast light)
  const blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), (() => {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, color: 0x000000 });
    const q = uv().sub(0.5).mul(2);
    m.opacityNode = smoothstep(1, 0.15, length(q)).mul(0.78);
    m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2;
    return m;
  })(), 16);
  blobs.renderOrder = -9; blobs.frustumCulled = false; blobs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  root.add(blobs);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 16; i++) blobs.setMatrixAt(i, _m.makeScale(0, 0, 0));
  const setBlob = (i, x, z, w, d, yaw = 0) => blobs.setMatrixAt(i, _m.compose(_p.set(x, 0.015 + i * 0.0006, z), _q.setFromAxisAngle(Y, yaw), _s.set(w, 1, d)));

  // ---- glows with an anamorphic streak
  const L = [[0, GATE.y, GATE.z + 1.4, 25, 1.0, 0.3, 0.05, 0.24]];
  for (const [x, z] of [[-12.2, -6], [12.2, -6], [-12.2, -21], [12.2, -21]]) L.push([x - Math.sign(x) * 0.45, 9.8, z, 5.2, 0.7, 0.86, 1.0, 0.3]);
  for (const [x, y, z] of [[-13.5, 29.4, -38], [27, 34.4, -44], [-31, 31.4, -14]]) L.push([x, y, z, 2.4, 1, 0.08, 0.04, 1.2]);
  const a0 = new Float32Array(L.length * 4), a1 = new Float32Array(L.length * 4);
  L.forEach((l, i) => { a0.set(l.slice(0, 4), i * 4); a1.set(l.slice(4), i * 4); });
  const glowMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const gp0 = attribute('gPos', 'vec4'), gp1 = attribute('gCol', 'vec4');
  glowMat.positionNode = Fn(() => {
    const c = gp0.xyz, toCam = normalize(cameraPosition.sub(c)), right = normalize(cross(vec3(0, 1, 0), toCam)), up = cross(toCam, right);
    return c.add(right.mul(positionLocal.x).add(up.mul(positionLocal.y)).mul(gp0.w)).add(toCam.mul(0.4));
  })();
  glowMat.colorNode = Fn(() => {
    const q = uv().sub(0.5).mul(2).toVar(), d = length(q);
    const g = pow(smoothstep(1, 0, d), 2.6).add(exp(abs(q.y).mul(-34)).mul(smoothstep(1, 0.05, abs(q.x))).mul(0.4));
    return vec4(gp1.xyz.mul(g).mul(gp1.w), 1);
  })();
  const glows = new THREE.Mesh(quad(L.length, { gPos: [a0, 4], gCol: [a1, 4] }), glowMat);
  glows.frustumCulled = false; glows.renderOrder = 5; root.add(glows);

  // ---- rain, animated entirely on the GPU
  const N = 420, rr = rng(4), rp = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) { const a = rr() * Math.PI * 2, d = 3 + Math.sqrt(rr()) * 15; rp.set([Math.cos(a) * d, rr() * 16, Math.sin(a) * d - 5, 15 + rr() * 6], i * 4); }
  const rainMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const ra = attribute('rPos', 'vec4'), rainAt = uniform(new THREE.Vector3()); // the shower follows the camera in cinematics
  rainMat.positionNode = Fn(() => {
    const y = mod(ra.y.sub(U.time.mul(ra.w)), 16), c = vec3(ra.x.add(y.mul(0.05)), y, ra.z).add(rainAt), toCam = normalize(cameraPosition.sub(c)), side = normalize(cross(vec3(0.05, 1, 0), toCam));
    return c.add(side.mul(positionLocal.x.mul(0.016))).add(vec3(0.05, 1, 0).mul(positionLocal.y.mul(0.62)));
  })();
  rainMat.colorNode = vec3(0.6, 0.72, 0.82).mul(smoothstep(0, 0.5, uv().y)).mul(0.13);
  const rain = new THREE.Mesh(quad(N, { rPos: [rp, 4] }), rainMat);
  rain.frustumCulled = false; rain.renderOrder = 6; root.add(rain);

  return { root, setBlob, flushBlobs: () => { blobs.instanceMatrix.needsUpdate = true; }, rain, rainAt, sun, back, ground, disc, triangles: yard.triangles };
}
