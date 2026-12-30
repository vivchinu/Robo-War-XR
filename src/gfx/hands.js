// Articulated hands driven by 25 tracked joints: the pilot's gloves, the giant robot hands and the guide holograms.
import * as THREE from 'three/webgpu';
import { Builder, PATTERN as P, capsule, cyl, box, sphere } from './builder.js';
import { createRigidMesh, createRigidSkeleton, segmentMatrix, solveIK } from './mech.js';
import { J, LONG_FINGERS, FINGER_DATA, THUMB_DATA } from '../xr/syntheticHand.js';

// Bones: 0 palm, 1-3 thumb, 4-6 index, 7-9 middle, 10-12 ring, 13-15 pinky, 16 forearm, 17 upper arm
const BONES = 18, FOREARM = 16, UPPER = 17;
const SEGMENTS = []; // [bone, jointA, jointB, nominal length]
for (let s = 0; s < 3; s++) SEGMENTS.push([1 + s, J.THUMB[s], J.THUMB[s + 1], THUMB_DATA.len[s]]);
LONG_FINGERS.forEach((ids, f) => { for (let s = 0; s < 3; s++) SEGMENTS.push([4 + f * 3 + s, ids[s + 1], ids[s + 2], FINGER_DATA[f].len[s]]); });

const FINGER_R = [[0.0105, 0.0095, 0.0085], [0.011, 0.01, 0.0088], [0.0105, 0.0094, 0.0083], [0.0092, 0.0082, 0.0074]];

/** Blue work glove with yellow pads, as in the reference. m = +1 right, -1 left. */
function gloveGeometry(m) {
  const b = new Builder();
  const cloth = { color: 0x1c3157, rough: 0.85, metal: 0 }, dark = { color: 0x10151f, rough: 0.7, metal: 0.1 };
  const yellow = { color: 0xf0b414, rough: 0.55, metal: 0 }, pale = { color: 0xd9dee2, rough: 0.5, metal: 0.1 };
  b.setBone(0);
  b.group([0, 0, 0], [0, 0, 0], [m, 1, 1], () => {
    b.box([0.078, 0.03, 0.082], [0.004, -0.002, -0.05], { ...cloth, bevel: 0.011 });
    b.box([0.066, 0.026, 0.03], [0.003, 0, -0.012], { ...cloth, bevel: 0.01 });
    b.box([0.024, 0.026, 0.055], [-0.028, -0.01, -0.038], { ...cloth, bevel: 0.01, rot: [0, 0.4, 0] }); // thumb base
    b.box([0.052, 0.009, 0.05], [0.003, 0.0165, -0.046], { ...dark, bevel: 0.003 }); // back plate
    b.box([0.034, 0.004, 0.032], [0.003, 0.0215, -0.044], { ...pale, bevel: 0.0015 });
    b.box([0.027, 0.002, 0.025], [0.003, 0.0238, -0.044], { ...dark, bevel: 0.0005 });
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) b.box([0.0095, 0.0014, 0.0026], [0.003 + s * 0.0035, 0.0252, -0.052 + i * 0.0072], { color: 0xbfefff, emissive: 0.5, bevel: 0, rot: [0, s * 0.7, 0] });
    for (let f = 0; f < 4; f++) b.box([0.0145, 0.009, 0.014], [FINGER_DATA[f].prox[0], 0.0125, FINGER_DATA[f].prox[2] + 0.006], { ...yellow, bevel: 0.003 });
    b.box([0.06, 0.004, 0.05], [0.006, -0.0185, -0.052], { ...dark, bevel: 0.0015 });
  });
  for (const [bone, , , len] of SEGMENTS) {
    b.setBone(bone);
    const thumb = bone < 4, f = thumb ? 0 : ((bone - 4) / 3) | 0, s = thumb ? bone - 1 : (bone - 4) % 3;
    const r = thumb ? [0.0135, 0.0122, 0.011][s] : FINGER_R[f][s], r2 = r * (s === 2 ? 0.86 : 0.95);
    b.add(capsule(r, r2, len * (s === 2 ? 0.86 : 1), 10), cloth);
    if (!(thumb && s === 0)) b.box([r * 1.5, 0.0045, len * 0.46], [0, r * 0.92, -len * 0.52], { ...(s === 1 ? yellow : dark), bevel: 0.0015 });
    if (s === 2) b.box([r * 1.3, 0.003, len * 0.4], [0, -r * 0.84, -len * 0.6], { ...dark, bevel: 0.001 });
  }
  b.setBone(FOREARM); // along -Z from the elbow end to the wrist, nominal 0.25 m
  const sleeve = (z0, z1, r0, r1, o) => b.add(cyl(r0, Math.abs(z1 - z0), 18, { r2: r1, bevel: 0.003 }), { ...o, pos: [0, 0, (z0 + z1) / 2], rot: [-Math.PI / 2, 0, 0], scale: [1, 1, 0.86] });
  sleeve(0.06, -0.155, 0.056, 0.047, cloth);
  sleeve(-0.15, -0.166, 0.05, 0.048, yellow);
  sleeve(-0.166, -0.186, 0.046, 0.045, dark);
  sleeve(-0.186, -0.2, 0.0475, 0.0465, yellow);
  sleeve(-0.2, -0.25, 0.041, 0.034, dark);
  sleeve(-0.045, -0.055, 0.0535, 0.053, pale);
  return b.build({ skinned: true });
}

/** Giant hydraulic hand and arm. Authored at human scale, drawn at robot scale. */
function robotGeometry(m) {
  const b = new Builder();
  const dark = { color: 0x1a1c20, rough: 0.55, metal: 0.65 }, steel = { color: 0x868c92, rough: 0.3, metal: 0.9 };
  const yellow = { color: 0xe0930c, rough: 0.42, metal: 0.25 }, pale = { color: 0xd4d8da, rough: 0.45, metal: 0.15 };
  const orange = { color: 0xff5a12, emissive: 0.45, rough: 0.4, metal: 0 }, cyan = { color: 0x39c6ff, emissive: 0.8, metal: 0 };
  b.setBone(0);
  b.group([0, 0, 0], [0, 0, 0], [m, 1, 1], () => {
    b.box([0.084, 0.034, 0.078], [0.004, -0.004, -0.05], { ...dark, bevel: 0.007 });
    b.box([0.074, 0.014, 0.058], [0.004, 0.018, -0.048], { ...pale, bevel: 0.005 });
    b.box([0.04, 0.004, 0.03], [0.004, 0.0262, -0.046], { ...dark, bevel: 0.001 });
    for (let i = 0; i < 3; i++) b.box([0.007, 0.003, 0.016], [-0.007 + i * 0.011, 0.028, -0.046], { ...cyan, bevel: 0 });
    b.box([0.03, 0.03, 0.05], [-0.034, -0.01, -0.034], { ...dark, bevel: 0.006, rot: [0, 0.45, 0] });
    b.box([0.012, 0.016, 0.06], [0.047, 0.002, -0.05], { ...yellow, bevel: 0.003 });
    b.add(cyl(0.013, 0.012, 14), { ...cyan, pos: [0.004, -0.021, -0.052] }); // palm emitter
    b.add(cyl(0.019, 0.01, 14), { ...steel, pos: [0.004, -0.02, -0.052] });
    for (let f = 0; f < 4; f++) b.add(cyl(0.0105, 0.018, 10), { ...steel, pos: [FINGER_DATA[f].prox[0], 0.002, FINGER_DATA[f].prox[2] + 0.004], rot: [0, 0, Math.PI / 2] });
  });
  for (const [bone, , , len] of SEGMENTS) {
    b.setBone(bone);
    const thumb = bone < 4, s = thumb ? bone - 1 : (bone - 4) % 3, w = thumb ? 0.021 : bone > 12 ? 0.0165 : 0.019;
    b.add(cyl(w * 0.52, w * 1.02, 12, { bevel: 0.0012 }), { ...steel, rot: [0, 0, Math.PI / 2] });
    b.box([w * 0.72, w * 0.72, len * 0.9], [0, 0, -len * 0.5], { ...dark, bevel: 0.002 });
    b.box([w, w * 0.78, len * 0.62], [0, w * 0.2, -len * 0.53], { ...(s === 1 ? yellow : dark), bevel: 0.003 });
    if (s === 0) b.box([w * 0.6, 0.004, len * 0.4], [0, w * 0.62, -len * 0.52], { ...pale, bevel: 0.001 });
    if (s === 1) b.box([w * 0.35, 0.003, len * 0.34], [0, w * 0.61, -len * 0.52], { ...orange, bevel: 0 });
    if (s === 2) b.box([w * 0.95, w * 0.9, len * 0.5], [0, -0.0005, -len * 0.7], { ...yellow, bevel: 0.004 });
  }
  // Forearm: authored in robot metres (nominal 2.0), so no extra scaling.
  b.setBone(FOREARM);
  const L = 2.0;
  b.add(cyl(0.3, 0.6, 18), { ...dark, rot: [0, 0, Math.PI / 2] });
  b.add(cyl(0.22, 0.68, 18), { ...steel, rot: [0, 0, Math.PI / 2] });
  b.box([0.34, 0.34, L * 0.86], [0, 0, -L * 0.48], { ...dark, bevel: 0.04 });
  b.add(box(0.62, 1.05, 0.56, { bevel: 0.08, top: [0.78, 0.8, 0, 0] }), { ...yellow, pos: [0, 0.05, -0.95], rot: [-Math.PI / 2, 0, 0] });
  b.box([0.4, 0.05, 0.62], [0, 0.34, -0.92], { ...dark, pattern: P.VENT });
  b.box([0.3, 0.05, 0.16], [0, 0.335, -1.36], { ...yellow, pattern: P.HAZARD });
  for (const x of [-0.24, 0.24]) {
    b.cyl(0.035, 1.5, [x, -0.16, -0.98], { ...steel, seg: 8, rot: [Math.PI / 2, 0, 0] });
    b.cyl(0.062, 0.7, [x, -0.16, -0.72], { ...dark, seg: 8, rot: [Math.PI / 2, 0, 0] });
    b.box([0.04, 0.16, 0.5], [x * 1.3, 0.06, -0.9], orange);
  }
  for (let i = 0; i < 4; i++) b.add(cyl(0.2 - i * 0.012, 0.07, 18), { ...(i % 2 ? steel : dark), pos: [0, 0, -1.58 - i * 0.085], rot: [Math.PI / 2, 0, 0] });
  b.add(cyl(0.16, 0.2, 16), { ...dark, pos: [0, 0, -1.93], rot: [Math.PI / 2, 0, 0] });
  b.setBone(UPPER);
  b.box([0.4, 0.4, L * 0.9], [0, 0, -L * 0.5], { ...dark, bevel: 0.05 });
  b.box([0.58, 0.44, 1.1], [0, 0.08, -0.95], { ...yellow, bevel: 0.08 });
  b.box([0.36, 0.05, 0.7], [0, 0.31, -0.95], { ...dark, pattern: P.VENT });
  b.add(cyl(0.36, 0.62, 18), { ...dark, rot: [0, 0, Math.PI / 2] });
  return b.build({ skinned: true });
}

export const ARM_LEN = 2.0;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _u = new THREE.Vector3(), _s = new THREE.Vector3(), _el = new THREE.Vector3(), _w = new THREE.Vector3();
const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);

export class HandRig {
  /** kind: 'glove' | 'robot' */
  constructor(kind, handedness, material) {
    this.side = handedness === 'left' ? -1 : 1;
    this.kind = kind;
    this.skeleton = createRigidSkeleton(BONES);
    this.mesh = createRigidMesh(kind === 'glove' ? gloveGeometry(this.side) : robotGeometry(this.side), material, this.skeleton);
    this.wrist = new THREE.Vector3(); // drawn wrist position
    this.elbow = new THREE.Vector3();
    this.scale = 1;
  }

  /**
   * joints: {pos[25], quat[25]}; wrist: where to draw the wrist; scale: size relative to the tracked hand;
   * shoulder: anchor for the arm IK (robot) or an estimated elbow direction (glove).
   */
  update(joints, wrist, scale, shoulder) {
    const bones = this.skeleton.bones, p = joints.pos, q = joints.quat;
    this.wrist.copy(wrist); this.scale = scale;
    bones[0].matrixWorld.compose(wrist, q[0], _s.set(scale, scale, scale));
    for (const [bone, ja, jb, len] of SEGMENTS) {
      _a.subVectors(p[ja], p[0]).multiplyScalar(scale).add(wrist);
      _b.subVectors(p[jb], p[0]).multiplyScalar(scale).add(wrist);
      _u.set(0, 1, 0).applyQuaternion(q[ja]);
      const m = segmentMatrix(bones[bone].matrixWorld, _a, _b, _u, len * scale), e = m.elements;
      for (let i = 0; i < 12; i++) e[i] *= scale; // basis was unit length; keep the measured bone length on Z
    }
    if (this.kind === 'glove') {
      // Elbow: behind the wrist, pulled toward the body so sleeves look natural.
      _el.set(0, 0, 1).applyQuaternion(q[0]);
      _w.set(this.side * 0.24, -0.42, 0.1).sub(wrist).normalize();
      _el.lerp(_w, 0.45).normalize().multiplyScalar(0.25).add(wrist);
      segmentMatrix(bones[FOREARM].matrixWorld, _el, wrist, _u.set(0, 1, 0).applyQuaternion(q[0]), 0.25);
      bones[UPPER].matrixWorld.copy(HIDE);
      this.elbow.copy(_el);
    } else if (shoulder) {
      _w.copy(wrist);
      solveIK(shoulder, _w, ARM_LEN, ARM_LEN, _u.set(this.side * 1.0, -0.9, 0.2), this.elbow);
      segmentMatrix(bones[FOREARM].matrixWorld, this.elbow, wrist, _u.set(this.side * 0.45, 1, 0.1), ARM_LEN);
      segmentMatrix(bones[UPPER].matrixWorld, shoulder, this.elbow, _u.set(this.side * 0.6, 1, 0), ARM_LEN);
    } else { bones[FOREARM].matrixWorld.copy(HIDE); bones[UPPER].matrixWorld.copy(HIDE); }
  }
}
