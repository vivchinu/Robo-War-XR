// The pilot's cockpit in pilot space (origin = eye point, -Z forward, metres, true human scale).
import * as THREE from 'three/webgpu';
import { uniform, vec3, float, mix, uv, attribute, smoothstep, abs, length, Fn, sin, step, fract, atan, positionLocal, normalView, positionViewDirection, dot, pow, max, floor, mod, vec2, texture } from 'three/tsl';
import { Builder, PATTERN as P, cyl } from './builder.js';
import { createUber, U } from './materials.js';

export function createCockpit(detail) {
  const group = new THREE.Group();
  const alarm = uniform(0), power = uniform(1);
  const mat = createUber(detail, { wet: 0, detailScale: 2.2, flash: vec3(1.5, 0.08, 0.02).mul(alarm).mul(attribute('aMat', 'vec4').x.mul(0.35).add(0.06)), glow: power });
  const b = new Builder();
  const yellow = { color: 0xe39c0e, rough: 0.42, metal: 0.15 }, dark = { color: 0x15171b, rough: 0.6, metal: 0.35 }, mid = { color: 0x2a2e35, rough: 0.5, metal: 0.5 };
  const steel = { color: 0x7b8187, rough: 0.35, metal: 0.9 }, cyan = { color: 0x39c6ff, emissive: 0.8 }, amber = { color: 0xffa21a, emissive: 0.8 }, red = { color: 0xff2a12, emissive: 0.7 };

  // Front bar and dash
  b.box([0.92, 0.035, 0.05], [0, -0.375, -0.66], { ...yellow, bevel: 0.01 });
  b.box([0.4, 0.15, 0.09], [0, -0.5, -0.66], { ...dark, bevel: 0.02, rot: [-0.25, 0, 0] });
  b.box([0.3, 0.09, 0.01], [0, -0.49, -0.612], { ...mid, bevel: 0.004, pattern: P.VENT, rot: [-0.25, 0, 0], uv: 6 });
  for (const s of [-1, 1]) b.group([0, 0, 0], [0, 0, 0], [s, 1, 1], () => {
    // side consoles
    b.box([0.24, 0.17, 0.5], [0.53, -0.49, -0.44], { ...yellow, bevel: 0.025, top: [0.86, 0.92, 0.01, 0] });
    b.box([0.26, 0.2, 0.46], [0.54, -0.66, -0.42], { ...dark, bevel: 0.02 });
    b.box([0.17, 0.008, 0.3], [0.54, -0.402, -0.4], { ...dark, bevel: 0.003 });
    for (let i = 0; i < 6; i++) b.box([0.022, 0.012, 0.016], [0.49 + (i % 3) * 0.045, -0.394, -0.33 - ((i / 3) | 0) * 0.04], { ...[cyan, amber, red, steel, amber, cyan][i], bevel: 0.002 });
    for (let i = 0; i < 3; i++) { b.cyl(0.011, 0.02, [0.49 + i * 0.045, -0.39, -0.46], { ...steel, seg: 10, bevel: 0.002 }); }
    b.box([0.1, 0.012, 0.05], [0.4, -0.415, -0.655], { ...yellow, pattern: P.HAZARD, uv: 9, bevel: 0.002 });
    // grab lever
    b.rod([0.4, -0.4, -0.62], [0.385, -0.3, -0.645], 0.011, { ...dark, seg: 10 });
    b.cyl(0.021, 0.045, [0.383, -0.285, -0.648], { ...dark, seg: 14, bevel: 0.006, rot: [0.2, 0, 0.1] });
    b.cyl(0.017, 0.012, [0.38, -0.259, -0.654], { ...amber, seg: 14, bevel: 0.003, rot: [0.2, 0, 0.1] });
    // instrument pod
    b.add(cyl(0.092, 0.05, 28, { bevel: 0.01 }), { ...dark, pos: [0.61, -0.27, -0.66], rot: [Math.PI / 2 - 0.25, 0, 0.35] });
    b.add(cyl(0.095, 0.014, 28, { bevel: 0.004 }), { ...steel, pos: [0.603, -0.264, -0.64], rot: [Math.PI / 2 - 0.25, 0, 0.35] });
    b.box([0.05, 0.14, 0.05], [0.62, -0.38, -0.66], { ...dark, bevel: 0.01 });
    // cab frame
    b.beam([0.74, -0.42, -0.66], [0.64, 0.5, -0.56], 0.055, { ...dark, bevel: 0.012, t2: 0.075 });
    b.beam([0.735, -0.36, -0.635], [0.645, 0.46, -0.535], 0.018, { ...yellow, bevel: 0.004 });
    b.beam([0.64, 0.5, -0.56], [0.66, 0.5, 0.6], 0.06, { ...dark, bevel: 0.012 });
    b.beam([0.74, -0.42, -0.66], [0.78, -0.42, 0.5], 0.06, { ...yellow, bevel: 0.012 });
    b.beam([0.78, -0.42, 0.42], [0.67, 0.5, 0.42], 0.07, { ...dark, bevel: 0.012 });
    b.beam([0.755, -0.4, -0.15], [0.66, 0.5, -0.05], 0.03, { ...steel, bevel: 0.006 });
    b.box([0.05, 0.62, 1.16], [0.8, -0.74, -0.08], { ...mid, bevel: 0.015, pattern: P.PANEL, uv: 3 });
    b.box([0.02, 0.05, 0.7], [0.765, -0.6, -0.05], { ...cyan, bevel: 0.004 });
    // hull skin of the robot's shoulders, seen just outside the cab
    b.box([0.5, 0.3, 0.9], [1.12, -0.56, -0.35], { color: 0xc4780c, rough: 0.45, metal: 0.25, bevel: 0.06, top: [0.8, 0.8, 0, 0.03] });
    b.box([0.3, 0.02, 0.52], [1.1, -0.405, -0.32], { ...dark, pattern: P.VENT, uv: 1.7, bevel: 0.004 });
    b.rod([0.86, -0.7, -0.75], [0.8, -0.3, -0.7], 0.018, { ...dark, seg: 8 });
  });

  // Roof with switches, light strip and hatch frame
  b.box([1.36, 0.05, 0.09], [0, 0.5, -0.56], { ...dark, bevel: 0.015 });
  b.box([0.9, 0.018, 0.02], [0, 0.468, -0.555], { ...yellow, pattern: P.HAZARD, uv: 7, bevel: 0.003 });
  b.box([1.36, 0.04, 0.9], [0, 0.56, 0.1], { ...mid, bevel: 0.01, pattern: P.PANEL, uv: 3 });
  b.box([0.34, 0.05, 0.3], [0, 0.525, -0.3], { ...dark, bevel: 0.012 });
  for (let i = 0; i < 8; i++) b.box([0.02, 0.014, 0.03], [-0.105 + (i % 4) * 0.07, 0.496, -0.36 + ((i / 4) | 0) * 0.09], { ...[amber, steel, cyan, steel, red, amber, steel, cyan][i], bevel: 0.003 });
  for (const s of [-1, 1]) b.box([0.03, 0.012, 0.6], [s * 0.42, 0.533, -0.1], { color: 0xcfe8ff, emissive: 0.7, bevel: 0.002 });
  for (const s of [-1, 1]) b.rod([s * 0.3, 0.52, -0.5], [s * 0.34, 0.5, 0.5], 0.012, { ...dark, seg: 7 });

  // Floor grille, pedals, rear wall
  b.box([1.5, 0.04, 0.9], [0, -1.24, 0.25], { ...dark, pattern: P.VENT, uv: 2, bevel: 0.01 });
  for (const s of [-1, 1]) b.box([0.13, 0.02, 0.22], [s * 0.17, -1.12, -0.3], { ...steel, bevel: 0.006, rot: [0.6, 0, 0] });
  b.box([1.5, 0.05, 0.06], [0, -1.22, -0.24], { ...yellow, pattern: P.HAZARD, uv: 5, bevel: 0.01 });
  b.box([1.6, 1.9, 0.06], [0, -0.35, 0.66], { ...mid, pattern: P.PANEL, uv: 2, bevel: 0.01 });
  b.box([0.5, 0.75, 0.12], [0, -0.45, 0.42], { ...dark, bevel: 0.04 });

  const hull = new THREE.Mesh(b.build(), mat);
  hull.frustumCulled = false;
  group.add(hull);

  // Two live dials: hull integrity and energy
  const dial = (value, color) => {
    const m = new THREE.MeshBasicNodeMaterial({ fog: false });
    m.colorNode = Fn(() => {
      const q = uv().sub(0.5).mul(2).toVar(), r = length(q), a = atan(q.x, q.y).div(Math.PI).toVar(); // -1..1, 0 = up
      const f = a.div(0.75).mul(0.5).add(0.5), on = step(0, f).mul(step(f, 1));
      const ticks = step(0.8, r).mul(step(r, 0.93)).mul(step(fract(f.mul(20).add(0.5)).sub(0.5).abs(), 0.12)).mul(on);
      const arc = step(0.6, r).mul(step(r, 0.74)).mul(on).mul(step(f, value)).mul(step(0.2, fract(f.mul(20))));
      const needle = smoothstep(0.03, 0.012, abs(f.sub(value)).mul(r)).mul(step(r, 0.78)).mul(step(0.12, r));
      return vec3(0.006, 0.01, 0.014).add(vec3(0.75, 0.85, 0.9).mul(ticks)).add(color.mul(arc).mul(1.1)).add(vec3(1.6, 0.35, 0.08).mul(needle)).add(vec3(0.3).mul(step(r, 0.1))).mul(power.mul(0.9).add(0.1));
    })();
    return new THREE.Mesh(new THREE.CircleGeometry(0.083, 36), m);
  };
  const uHull = uniform(1), uEnergy = uniform(1), uOver = uniform(0);
  const dl = dial(uHull, mix(vec3(1, 0.1, 0.03), vec3(0.15, 0.95, 0.45), smoothstep(0.2, 0.6, uHull))), dr = dial(uEnergy, vec3(0.12, 0.7, 1));
  dl.position.set(-0.6, -0.262, -0.6325); dr.position.set(0.6, -0.262, -0.6325);
  dl.rotation.set(-0.25, 0.35, 0, 'YXZ'); dr.rotation.set(-0.25, -0.35, 0, 'YXZ');
  group.add(dl, dr);

  // Overdrive meter along the front bar
  const om = new THREE.MeshBasicNodeMaterial({ fog: false });
  om.colorNode = Fn(() => {
    const x = uv().x, cell = step(0.12, fract(x.mul(24))), lit = step(x, uOver).mul(cell), full = step(0.995, uOver);
    return vec3(0.012, 0.011, 0.008).add(vec3(1.5, 0.72, 0.08).mul(lit).mul(mix(float(0.7), sin(U.time.mul(12)).mul(0.4).add(1.1), full)));
  })();
  const over = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.016), om);
  over.position.set(0, -0.3565, -0.645); over.rotation.x = -1.1;
  group.add(over);

  // Shield dome, shown while guarding
  const sm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const uShield = uniform(0), uShieldHit = uniform(0), uParry = uniform(0);
  sm.colorNode = Fn(() => {
    const p = vec2(uv().x.mul(26), uv().y.mul(15)).toVar();
    // hexagon distance field
    const s = vec2(1, 1.7320508), a = mod(p, s).sub(s.mul(0.5)), h = mod(p.add(s.mul(0.5)), s).sub(s.mul(0.5));
    const g = mix(h, a, step(dot(a, a), dot(h, h))).abs().toVar();
    const edge = smoothstep(0.4, 0.5, max(dot(g, vec2(0.5, 0.8660254)), g.x));
    const fade = smoothstep(0, 0.28, uv().x).mul(smoothstep(1, 0.72, uv().x)).mul(smoothstep(0, 0.3, uv().y)).mul(smoothstep(1, 0.7, uv().y));
    const wave = sin(uv().y.mul(18).sub(U.time.mul(5))).mul(0.2).add(0.8);
    const c = mix(vec3(0.1, 0.55, 1), vec3(1.4, 1.0, 0.3), uParry);
    return c.mul(edge.mul(0.36).mul(wave).add(0.045).add(uShieldHit.mul(edge.mul(0.9).add(0.07)))).mul(fade).mul(uShield);
  })();
  const shield = new THREE.Mesh(new THREE.SphereGeometry(1.25, 24, 14, Math.PI * 1.2, Math.PI * 0.6, Math.PI * 0.28, Math.PI * 0.42), sm);
  shield.renderOrder = 20; shield.visible = false; group.add(shield);

  return { group, hull, alarm, power, uHull, uEnergy, uOver, shield, uShield, uShieldHit, uParry, triangles: b.triangles };
}
