// Service gantry over the hero robot on the title and launch scenes: two KUMA arms that weld, then fold away.
import * as THREE from 'three/webgpu';
import { Builder, PATTERN as P } from './builder.js';
import { createUber } from './materials.js';
import { ServiceArm } from './arm.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), _p = V(), _t = V();
// Weld points in the hero robot's own frame, for the right side
const JOBS = [[1.25, 5.0, -0.35], [0.62, 4.55, -0.82], [1.5, 4.35, -0.45], [0.45, 3.75, -0.85], [1.1, 4.75, -0.7]];

export function createHangar(scene, { detail, uber, uberMirror, assets }) {
  const group = new THREE.Group(); scene.add(group);
  const b = new Builder(), yel = { color: 0xc07a10, rough: 0.5, metal: 0.3 }, dark = { color: 0x23272c, rough: 0.55, metal: 0.5 }, lamp = { color: 0xeaf4ff, emissive: 1.3 };
  for (const s of [-1, 1]) {
    for (const z of [-1.1, 1.1]) b.beam([s * 5.6, 0, z * 1.5], [s * 5.0, 9.6, z], 0.34, { ...yel, bevel: 0.04 }); for (let i = 0; i < 4; i++) b.beam([s * (5.5 - i * 0.15), 1.2 + i * 2.1, -1.5 + i * 0.1], [s * (5.4 - i * 0.15), 2.9 + i * 2.1, 1.4 - i * 0.1], 0.14, dark);
    b.box([1.1, 0.7, 4.6], [s * 5.6, 0.35, 0], { ...yel, pattern: P.HAZARD, bevel: 0.06 }); b.box([1.5, 0.45, 1.5], [s * 2.9, 9.35, 0], { ...dark, bevel: 0.06 }); b.cyl(0.62, 0.3, [s * 2.9, 9.0, 0], { ...yel, seg: 22 }); b.box([1.6, 0.16, 0.3], [s * 1.0, 9.42, -1.2], lamp);
    b.rod([s * 3.3, 9.6, 0.4], [s * 4.8, 8.9, 0.5], 0.06, dark); b.rod([s * 3.3, 9.6, 0.6], [s * 4.8, 8.7, 0.7], 0.05, dark);
  }
  for (const z of [-1.1, 1.1]) { b.beam([-5.2, 9.75, z], [5.2, 9.75, z], 0.36, { ...yel, bevel: 0.04 }); b.beam([-5.2, 10.7, z], [5.2, 10.7, z], 0.24, dark); for (let i = 0; i < 9; i++) b.beam([-5 + i * 1.11, i % 2 ? 9.8 : 10.7, z], [-5 + (i + 1) * 1.11, i % 2 ? 10.7 : 9.8, z], 0.12, dark); }
  b.box([10.6, 0.3, 0.12], [0, 9.75, -1.34], { ...yel, pattern: P.HAZARD });
  const geo = b.build(), mk = (g, m, flip) => { const x = new THREE.Mesh(g, m); if (flip) { x.scale.y = -1; x.renderOrder = -20; } group.add(x); return x; }; mk(geo, uber); mk(geo, uberMirror, true);

  const K = assets.kuma, mat = createUber(detail, { maps: { ...K.maps, uvScale: 0.13 }, wet: 0.3 }), matMirror = createUber(detail, { maps: { color: K.maps.color, orm: K.maps.orm, uvScale: 0.13 }, mirror: true });
  const arms = [-1, 1].map((s) => {
    const root = new THREE.Matrix4().makeRotationY(s > 0 ? 0 : Math.PI).setPosition(s * 2.9, 8.86, 0), arm = new ServiceArm(K.lods[0], mat, root, 0.115); arm.speed = 1.5; group.add(arm.mesh);
    const m = arm.mesh.clone(); m.geometry = K.lods[1]; m.material = matMirror; m.bind(arm.skeleton, new THREE.Matrix4()); m.scale.y = -1; m.renderOrder = -20; m.frustumCulled = false; group.add(m);
    for (let i = 0; i < 80; i++) arm.reach(_t.set(s * 3.4, 6.2, -1.2), 0.05, 1);
    return { s, arm, job: s > 0 ? 0 : 2, left: 1 + (s > 0 ? 0 : 1.2), at: V(), weld: 0 };
  });

  return {
    group,
    place(x, z, yaw) { group.position.set(x, 0, z); group.rotation.y = yaw; group.updateMatrixWorld(true); },
    /** working: weld the hero; otherwise the arms lift clear. onWeld(point) fires while the torch burns. */
    update(dt, working, fx, onWeld) {
      if (!group.visible) return;
      for (const a of arms) {
        const j = JOBS[a.job]; if (working) _t.set(j[0] * a.s, j[1], j[2]); else _t.set(a.s * 3.7, 6.9, -1.1);
        a.at.lerp(_t, 1 - Math.exp(-dt * 5)); const gap = a.arm.reach(a.at, dt, 2);
        if (!working) { a.weld = 0; continue; }
        if (gap < 0.22) { a.left -= dt; a.weld += dt; _p.copy(a.arm.tip).applyMatrix4(group.matrixWorld); if (a.weld > 0.15 && Math.sin(a.weld * 9) > -0.55) { if (Math.random() < dt * 40) fx.spark(_p, 3, { color: [0.75, 0.88, 1], speed: 3.4, size: 0.018, life: 0.7 }); if (Math.random() < dt * 24) { fx.glow(_p, 0.5 + Math.random() * 0.5, [0.45, 0.7, 1], 0.07); fx.flashLight(_p, [0.4, 0.65, 1], 1.6 + Math.random(), 0.09); onWeld?.(_p); } } }
        if (a.left <= 0) { a.job = (a.job + 2) % JOBS.length; a.left = 1.6 + Math.random() * 1.6; a.weld = 0; }
      }
    },
  };
}
