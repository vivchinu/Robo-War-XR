// Fighting robots: one merged, rigidly skinned mesh per robot (1 draw call), posed with two-bone IK.
import * as THREE from 'three/webgpu';
import { Builder, PATTERN as P, box, cyl, lathe } from './builder.js';

export const BONE = { PELVIS: 0, TORSO: 1, HEAD: 2, UARM: [3, 4], FARM: [5, 6], HAND: [7, 8], THIGH: [9, 10], SHIN: [11, 12], FOOT: [13, 14] };
export const BONES = 15;
export const LEN = { upper: 1.3, fore: 1.25, thigh: 1.25, shin: 1.25, ankle: 0.38 };
export const SHOULDER = new THREE.Vector3(1.32, 1.18, 0);
export const HIP = new THREE.Vector3(0.56, -0.12, 0);

export const STYLES = {
  player: { armor: 0xe0930c, armor2: 0x24374f, dark: 0x16181c, steel: 0x7c8288, accent: 0xd8dde0, glow: 0x39c6ff, head: 'cab' },
  rivet: { armor: 0x2f7d6d, armor2: 0x8a8f8c, dark: 0x17191b, steel: 0x747a7e, accent: 0xe8b21a, glow: 0xffb21c, head: 'dozer' },
  kraken: { armor: 0x7d1f24, armor2: 0x2b2f38, dark: 0x121317, steel: 0x6a7076, accent: 0xc9c2b4, glow: 0xff3a1c, head: 'horned' },
  overlord: { armor: 0x202127, armor2: 0x8f7434, dark: 0x0b0c0f, steel: 0x858a92, accent: 0xe6e2d8, glow: 0xb04bff, head: 'crown' },
};

export function buildMech(style) {
  const S = STYLES[style], b = new Builder();
  const armor = { color: S.armor, rough: 0.42, metal: 0.25, bevel: 0.05 };
  const plate = { color: S.armor2, rough: 0.45, metal: 0.4, bevel: 0.04 };
  const dark = { color: S.dark, rough: 0.6, metal: 0.6, bevel: 0.025 };
  const steel = { color: S.steel, rough: 0.32, metal: 0.9, bevel: 0.02 };
  const pale = { color: S.accent, rough: 0.5, metal: 0.1, bevel: 0.03 };
  const glow = { color: S.glow, emissive: 1, rough: 0.4, metal: 0, bevel: 0.01 };
  const gear = (r, h, pos, rot = [0, 0, Math.PI / 2]) => {
    b.add(cyl(r, h, 18, { bevel: 0.03 }), { ...dark, pos, rot });
    b.add(cyl(r * 0.78, h * 1.12, 18, { bevel: 0.02 }), { ...steel, pos, rot });
    b.add(cyl(r * 0.46, h * 1.24, 12, { bevel: 0.02 }), { ...armor, pos, rot });
    b.add(cyl(r * 0.2, h * 1.34, 8, { bevel: 0.01 }), { ...dark, pos, rot });
  };

  // ---- pelvis
  b.setBone(BONE.PELVIS);
  b.box([0.95, 0.42, 0.72], [0, 0, 0], dark);
  b.box([0.5, 0.5, 0.3], [0, -0.1, -0.38], { ...armor, top: [1.25, 1, 0, 0] });
  b.box([0.34, 0.12, 0.05], [0, 0.02, -0.55], { ...armor, pattern: P.HAZARD });
  b.box([0.6, 0.42, 0.26], [0, 0, 0.42], plate);
  b.cyl(0.36, 0.42, [0, 0.36, 0], { ...dark, seg: 16 });
  for (let i = 0; i < 3; i++) b.cyl(0.41, 0.06, [0, 0.27 + i * 0.12, 0], { ...steel, seg: 16 });
  for (const s of [-1, 1]) gear(0.3, 0.26, [s * 0.5, -0.12, 0]);

  // ---- torso
  b.setBone(BONE.TORSO);
  b.box([1.25, 0.5, 0.95], [0, 0.32, 0], { ...dark, top: [1.25, 1.1, 0, 0] });
  b.box([1.95, 0.95, 1.2], [0, 0.98, 0.02], { ...dark, bevel: 0.08 });
  b.box([0.98, 0.72, 0.3], [0, 0.62, -0.6], { ...plate, top: [1.2, 1, 0, -0.1] }); // abdomen
  for (const s of [-1, 1]) {
    b.group([0, 0, 0], [0, 0, 0], [s, 1, 1], () => {
      b.box([0.84, 0.72, 0.34], [0.52, 1.08, -0.68], { ...armor, bevel: 0.07, top: [0.94, 0.7, -0.02, 0.06], rot: [0, -0.16, 0] }); // pectoral
      b.box([0.5, 0.08, 0.04], [0.56, 0.84, -0.87], { ...dark, rot: [0, -0.16, 0] });
      b.box([0.36, 0.2, 0.05], [0.62, 1.14, -0.86], { ...dark, pattern: P.VENT, rot: [0.03, -0.16, 0] });
      b.box([0.26, 0.05, 0.05], [0.42, 1.34, -0.86], { ...glow, rot: [0.1, -0.16, 0] });
      b.box([0.42, 0.34, 0.95], [0.86, 1.52, 0.02], { ...armor, top: [0.72, 0.85, -0.05, 0], bevel: 0.06 }); // collar
      b.box([0.3, 0.05, 0.6], [0.83, 1.7, 0.02], { ...dark, pattern: P.VENT });
      b.box([0.3, 0.7, 0.7], [0.98, 0.72, 0.02], { ...plate, top: [1, 1.2, 0.05, 0] });
      b.cyl(0.075, 0.62, [0.47, 0.12, -0.36], { ...steel, seg: 8, rot: [0.22, 0, -0.16] }); // hydraulic rams
      b.cyl(0.11, 0.34, [0.52, 0.32, -0.32], { ...dark, seg: 8, rot: [0.22, 0, -0.16] });
      b.cyl(0.13, 0.95, [0.44, 1.55, 0.72], { ...steel, seg: 10, rot: [-0.18, 0, 0] }); // exhausts
      b.cyl(0.155, 0.22, [0.44, 1.98, 0.64], { ...dark, seg: 10, rot: [-0.18, 0, 0] });
      b.add(cyl(0.36, 0.3, 18, { bevel: 0.04 }), { ...dark, pos: [1.08, 1.18, 0], rot: [0, 0, Math.PI / 2] });
      b.beam([0.3, 0.45, 0.6], [0.72, 1.3, 0.72], 0.07, { ...plate });
    });
  }
  b.box([1.15, 0.8, 0.45], [0, 1.05, 0.72], { ...plate, bevel: 0.06 }); // back unit
  b.box([0.8, 0.5, 0.08], [0, 1.05, 0.97], { ...dark, pattern: P.VENT });
  b.box([1.0, 0.13, 0.05], [0, 0.34, -0.79], { ...armor, pattern: P.HAZARD, rot: [-0.1, 0, 0] });
  // chest reactor
  b.group([0, 1.12, -0.82], [Math.PI / 2, 0, 0], [1, 1, 1], () => {
    b.cyl(0.24, 0.16, [0, 0, 0], { ...steel, seg: 18 });
    b.cyl(0.18, 0.19, [0, 0, 0], { ...dark, seg: 18 });
    b.cyl(0.13, 0.215, [0, 0, 0], { ...glow, seg: 16 });
  });

  // ---- head
  b.setBone(BONE.HEAD);
  b.cyl(0.2, 0.3, [0, 0.02, 0], { ...dark, seg: 12 });
  if (S.head === 'cab') { // truck-cab head like a work vehicle
    b.box([0.86, 0.5, 0.78], [0, 0.4, -0.02], { ...armor, bevel: 0.07, top: [0.88, 0.8, 0, 0.06] });
    b.box([0.7, 0.23, 0.06], [0, 0.47, -0.39], { color: 0x0a1016, rough: 0.08, metal: 0.6, rot: [-0.18, 0, 0] });
    b.box([0.92, 0.1, 0.22], [0, 0.7, -0.14], dark);
    for (let i = 0; i < 6; i++) b.box([0.1, 0.06, 0.05], [-0.34 + i * 0.136, 0.7, -0.26], { color: 0xfff1d0, emissive: 1.1 });
    for (const s of [-1, 1]) { b.box([0.17, 0.1, 0.05], [s * 0.27, 0.24, -0.42], { color: 0xfff1d0, emissive: 1 }); b.box([0.1, 0.32, 0.4], [s * 0.45, 0.4, 0.05], dark); }
  } else if (S.head === 'dozer') { // cyclops with a scoop jaw
    b.box([0.78, 0.48, 0.74], [0, 0.42, 0], { ...armor, bevel: 0.08, top: [0.8, 0.8, 0, 0] });
    b.add(cyl(0.21, 0.16, 18), { ...steel, pos: [0, 0.46, -0.38], rot: [Math.PI / 2, 0, 0] });
    b.add(cyl(0.15, 0.2, 18), { ...glow, pos: [0, 0.46, -0.38], rot: [Math.PI / 2, 0, 0] });
    b.box([0.86, 0.24, 0.42], [0, 0.14, -0.2], { color: S.accent, rough: 0.5, metal: 0.3, bevel: 0.03, top: [0.9, 0.7, 0, 0.06], pattern: P.HAZARD });
    for (const s of [-1, 1]) b.box([0.1, 0.3, 0.3], [s * 0.42, 0.46, 0.05], dark);
    b.cyl(0.025, 0.6, [0.28, 0.9, 0.2], { ...steel, seg: 5 });
  } else if (S.head === 'horned') {
    b.box([0.62, 0.5, 0.8], [0, 0.4, -0.04], { ...armor, bevel: 0.07, top: [0.7, 0.72, 0, 0.1] });
    b.box([0.42, 0.24, 0.32], [0, 0.18, -0.38], { ...dark, top: [1.3, 1, 0, 0] });
    for (const s of [-1, 1]) {
      b.box([0.24, 0.06, 0.06], [s * 0.17, 0.46, -0.415], { ...glow, rot: [0, 0, s * 0.32] });
      b.beam([s * 0.26, 0.55, 0.05], [s * 0.62, 0.86, -0.02], 0.15, { ...pale, bevel: 0.03 });
      b.beam([s * 0.6, 0.83, -0.02], [s * 0.66, 1.24, -0.22], 0.1, { ...pale, bevel: 0.03 });
      for (let i = 0; i < 3; i++) b.box([0.07, 0.16, 0.06], [s * (0.05 + i * 0.075), 0.08, -0.54 + i * 0.03], { ...pale, top: [0.2, 0.2, 0, 0], rot: [Math.PI, 0, 0] });
    }
  } else { // crown
    b.box([0.6, 0.62, 0.7], [0, 0.44, 0], { ...armor, bevel: 0.06, top: [0.8, 0.85, 0, 0] });
    b.box([0.46, 0.3, 0.12], [0, 0.26, -0.37], { ...pale, top: [1.2, 1, 0, 0] });
    b.box([0.52, 0.055, 0.06], [0, 0.55, -0.37], glow);
    b.box([0.07, 0.24, 0.06], [0, 0.43, -0.39], glow);
    for (const s of [-1, 0, 1]) b.box([0.12, s ? 0.5 : 0.72, 0.3], [s * 0.26, s ? 0.95 : 1.05, 0.04], { ...plate, top: [0.3, 0.35, s * 0.08, 0.08], rot: [0, 0, -s * 0.18] });
  }

  // ---- limbs. Local frame: joint at origin, -Z toward the next joint, +Y = outer face.
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1;
    // upper arm
    b.setBone(BONE.UARM[i]);
    b.add(cyl(0.34, 0.5, 18, { bevel: 0.05 }), { ...dark, rot: [0, 0, Math.PI / 2] });
    b.box([0.4, 0.4, 0.95], [0, 0, -0.68], { ...dark, bevel: 0.05 });
    b.box([0.52, 0.3, 0.66], [0, 0.14, -0.72], { ...plate, bevel: 0.05 });
    b.box([0.94, 0.36, 0.98], [0, 0.4, -0.1], { ...armor, bevel: 0.1, top: [0.78, 0.76, 0, 0] }); // pauldron
    b.box([0.62, 0.05, 0.3], [0, 0.6, -0.06], { ...armor, pattern: P.HAZARD });
    b.box([0.98, 0.1, 0.16], [0, 0.26, -0.5], dark);
    for (const x of [-0.27, 0.27]) { b.cyl(0.05, 0.8, [x, -0.12, -0.72], { ...steel, seg: 7, rot: [Math.PI / 2, 0, 0] }); b.cyl(0.08, 0.36, [x, -0.12, -0.5], { ...dark, seg: 7, rot: [Math.PI / 2, 0, 0] }); }
    if (style === 'overlord') { b.box([0.3, 0.3, 1.0], [0, 0.78, -0.1], { ...dark }); b.add(cyl(0.11, 0.5, 12), { ...steel, pos: [0, 0.78, -0.72], rot: [Math.PI / 2, 0, 0] }); b.add(cyl(0.07, 0.52, 12), { ...glow, pos: [0, 0.78, -0.72], rot: [Math.PI / 2, 0, 0] }); }
    if (style === 'kraken') for (let k = 0; k < 3; k++) b.box([0.14, 0.34, 0.14], [(k - 1) * 0.28, 0.72, -0.08], { ...pale, top: [0.1, 0.1, 0, 0], bevel: 0.01 });

    // forearm
    b.setBone(BONE.FARM[i]);
    gear(0.27, 0.46, [0, 0, 0]);
    b.box([0.44, 0.44, 0.9], [0, 0, -0.62], { ...dark, bevel: 0.05 });
    b.add(box(0.66, 0.92, 0.6, { bevel: 0.09, top: [0.8, 0.86, 0, 0] }), { ...armor, pos: [0, 0.06, -0.62], rot: [Math.PI / 2, 0, 0] });
    b.box([0.42, 0.06, 0.52], [0, 0.36, -0.6], { ...dark, pattern: P.VENT });
    b.box([0.12, 0.07, 0.34], [0.2, 0.355, -0.6], glow);
    b.add(cyl(0.29, 0.14, 18, { bevel: 0.03 }), { ...steel, pos: [0, 0, -1.12], rot: [Math.PI / 2, 0, 0] });
    b.add(cyl(0.24, 0.24, 18, { bevel: 0.03 }), { ...dark, pos: [0, 0, -1.18], rot: [Math.PI / 2, 0, 0] });

    // fist
    b.setBone(BONE.HAND[i]);
    b.box([0.52, 0.34, 0.42], [0, 0, -0.18], { ...dark, bevel: 0.05 });
    b.box([0.46, 0.1, 0.36], [0, 0.2, -0.17], { ...pale, bevel: 0.03 });
    b.box([0.2, 0.03, 0.14], [0, 0.26, -0.16], dark);
    for (let f = 0; f < 4; f++) {
      const x = (f - 1.5) * 0.14;
      b.box([0.125, 0.17, 0.2], [x, 0.06, -0.46], { ...plate, bevel: 0.035 });
      b.box([0.12, 0.2, 0.17], [x, -0.12, -0.5], { ...dark, bevel: 0.035 });
      b.box([0.115, 0.13, 0.17], [x, -0.2, -0.34], { ...steel, bevel: 0.03 });
      b.box([0.09, 0.05, 0.05], [x, 0.13, -0.53], armor);
    }
    b.box([0.14, 0.16, 0.34], [-s * 0.31, -0.08, -0.3], { ...plate, bevel: 0.04, rot: [0, s * 0.35, 0] });

    // thigh
    b.setBone(BONE.THIGH[i]);
    b.box([0.44, 0.46, 1.0], [0, 0, -0.62], { ...dark, bevel: 0.05 });
    b.add(box(0.62, 0.9, 0.4, { bevel: 0.07, top: [1.12, 1.1, 0, 0] }), { ...armor, pos: [0, 0.17, -0.55], rot: [Math.PI / 2, 0, 0] });
    b.box([0.4, 0.05, 0.24], [0, 0.39, -0.42], { ...pale, pattern: P.VENT });
    for (const x of [-0.29, 0.29]) b.cyl(0.055, 0.85, [x, -0.14, -0.62], { ...steel, seg: 7, rot: [Math.PI / 2, 0, 0] });

    // shin
    b.setBone(BONE.SHIN[i]);
    gear(0.31, 0.56, [0, 0, 0]);
    b.box([0.4, 0.4, 1.0], [0, 0, -0.62], { ...dark, bevel: 0.05 });
    b.add(box(0.72, 0.95, 0.52, { bevel: 0.09, top: [0.74, 0.8, 0, 0] }), { ...plate, pos: [0, 0.1, -0.74], rot: [Math.PI / 2, 0, 0] });
    b.box([0.46, 0.18, 0.3], [0, 0.33, -0.16], { ...armor, bevel: 0.06 }); // knee cap
    b.box([0.38, 0.05, 0.3], [0, 0.36, -0.86], { ...armor, pattern: P.HAZARD });
    b.box([0.28, 0.3, 0.5], [0, -0.26, -0.7], { ...dark, pattern: P.VENT });

    // foot (axis-aligned, ankle at origin)
    b.setBone(BONE.FOOT[i]);
    b.cyl(0.21, 0.5, [0, 0, 0], { ...steel, seg: 14, rot: [0, 0, Math.PI / 2] });
    b.box([0.66, 0.3, 0.9], [0, -0.2, -0.12], { ...dark, bevel: 0.06, top: [0.75, 0.6, 0, 0.04] });
    b.box([0.7, 0.2, 0.44], [0, -0.25, -0.62], { ...armor, bevel: 0.05, top: [0.85, 0.55, 0, 0.08] });
    b.box([0.72, 0.09, 1.28], [0, -0.33, -0.2], { ...dark, bevel: 0.02 });
    b.box([0.42, 0.24, 0.3], [0, -0.22, 0.42], plate);
  }
  const g = b.build({ skinned: true });
  g.userData.triangles = b.triangles;
  return g;
}

// ------------------------------------------------------------------ posing helpers

/** Bones that live outside the scene graph; their matrixWorld is written directly each frame. */
export function createRigidSkeleton(count) {
  const bones = Array.from({ length: count }, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; b.matrixWorldAutoUpdate = false; return b; });
  return new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
}

export function createRigidMesh(geometry, material, skeleton) {
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.bindMode = THREE.DetachedBindMode;
  mesh.bind(skeleton, new THREE.Matrix4());
  mesh.frustumCulled = false;
  return mesh;
}

const _z = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3();

/** Matrix with origin a, -Z toward b, +Y near `up`, stretched along Z so nominal length reaches b. */
export function segmentMatrix(out, a, b, up, nominal = 0) {
  _z.subVectors(a, b);
  const len = _z.length() || 1e-6;
  _z.divideScalar(len);
  _x.crossVectors(up, _z);
  if (_x.lengthSq() < 1e-8) _x.set(1, 0, 0);
  _x.normalize();
  _y.crossVectors(_z, _x);
  out.makeBasis(_x, _y, nominal ? _z.multiplyScalar(len / nominal) : _z);
  return out.setPosition(a);
}

/** Two-bone IK. Clamps `target` to reach (in place) and writes the middle joint. */
export function solveIK(root, target, l1, l2, pole, mid) {
  _d.subVectors(target, root);
  let d = _d.length();
  const max = (l1 + l2) * 0.998, min = Math.abs(l1 - l2) + 0.05;
  if (d > max || d < min) { const c = THREE.MathUtils.clamp(d, min, max); _d.multiplyScalar(c / (d || 1)); target.copy(root).add(_d); d = c; }
  _d.divideScalar(d);
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d));
  if (_p.lengthSq() < 1e-8) _p.set(0, 1, 0);
  _p.normalize();
  return mid.copy(root).addScaledVector(_d, a).addScaledVector(_p, h);
}

/**
 * Poses a full robot from high-level targets given in the robot's local frame (forward = -Z).
 * pose: { pelvis:Vector3, torsoRot:Euler, headRot:Euler, hands:[Vector3,Vector3], handDir:[Vector3,Vector3], feet:[{pos,yaw,pitch}] }
 */
export class MechPoser {
  constructor() {
    this.local = Array.from({ length: BONES }, () => new THREE.Matrix4());
    this.joints = { shoulder: [new THREE.Vector3(), new THREE.Vector3()], elbow: [new THREE.Vector3(), new THREE.Vector3()], hand: [new THREE.Vector3(), new THREE.Vector3()], head: new THREE.Vector3(), chest: new THREE.Vector3() };
    this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._v = new THREE.Vector3(); this._w = new THREE.Vector3(); this._t = new THREE.Vector3(); this._one = new THREE.Vector3(1, 1, 1);
    this._k = new THREE.Vector3(); this._m = new THREE.Matrix4();
  }

  solve(pose) {
    const L = this.local, v = this._v, w = this._w, t = this._t, k = this._k, J = this.joints;
    this._e.set(pose.torsoRot.x * 0.25, pose.torsoRot.y * 0.35, pose.torsoRot.z * 0.4);
    L[BONE.PELVIS].compose(pose.pelvis, this._q.setFromEuler(this._e), this._one);
    v.set(0, 0.42, 0).applyMatrix4(L[BONE.PELVIS]);
    L[BONE.TORSO].compose(v, this._q.setFromEuler(pose.torsoRot), this._one);
    v.set(0, 1.62, -0.12).applyMatrix4(L[BONE.TORSO]);
    L[BONE.HEAD].compose(v, this._q.setFromEuler(pose.headRot), this._one);
    J.head.set(0, 0.42, -0.05).applyMatrix4(L[BONE.HEAD]);
    J.chest.set(0, 0.95, -0.1).applyMatrix4(L[BONE.TORSO]);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      const sh = J.shoulder[i].set(SHOULDER.x * s, SHOULDER.y, SHOULDER.z).applyMatrix4(L[BONE.TORSO]);
      const hand = t.copy(pose.hands[i]);
      const el = solveIK(sh, hand, LEN.upper, LEN.fore, w.set(s * 0.9, -0.75, 0.55), J.elbow[i]);
      segmentMatrix(L[BONE.UARM[i]], sh, el, v.set(s, 0.9, 0), LEN.upper);
      segmentMatrix(L[BONE.FARM[i]], el, hand, v.set(s * 0.8, 0.9, 0.2), LEN.fore);
      J.hand[i].copy(hand);
      w.copy(hand).add(pose.handDir[i]);
      segmentMatrix(L[BONE.HAND[i]], hand, w, v.set(s * 0.35, 1, 0.1));
      // legs
      const hip = k.set(HIP.x * s, HIP.y, HIP.z).applyMatrix4(L[BONE.PELVIS]);
      const foot = pose.feet[i];
      t.copy(foot.pos); t.y += LEN.ankle;
      const knee = solveIK(hip, t, LEN.thigh, LEN.shin, w.set(s * 0.22, 0, -1), new_mid);
      segmentMatrix(L[BONE.THIGH[i]], hip, knee, v.set(s * 0.1, 0.1, -1), LEN.thigh);
      segmentMatrix(L[BONE.SHIN[i]], knee, t, v.set(s * 0.1, 0.1, -1), LEN.shin);
      this._e.set(foot.pitch || 0, foot.yaw || 0, 0, 'YXZ');
      L[BONE.FOOT[i]].compose(t, this._q.setFromEuler(this._e), this._one);
    }
  }

  write(skeleton, root) {
    for (let i = 0; i < BONES; i++) skeleton.bones[i].matrixWorld.multiplyMatrices(root, this.local[i]);
  }
}
const new_mid = new THREE.Vector3();

export function createPose() {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  return {
    pelvis: V(0, 2.75, 0), torsoRot: new THREE.Euler(), headRot: new THREE.Euler(),
    hands: [V(-0.9, 3.6, -1.1), V(0.9, 3.6, -1.1)], handDir: [V(0, 0.3, -1), V(0, 0.3, -1)],
    feet: [{ pos: V(-0.75, 0, 0), yaw: 0.15, pitch: 0 }, { pos: V(0.75, 0, 0), yaw: -0.15, pitch: 0 }],
  };
}
