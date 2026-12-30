// Articulated hands driven by 25 tracked joints: the pilot's gloves, the giant robot hands and the guide holograms.
import * as THREE from 'three/webgpu';
import { Builder, PATTERN as P, capsule, cyl, lathe, smoothNormals } from './builder.js';
import { createRigidMesh, createRigidSkeleton, segmentMatrix } from './mech.js';
import { PilotArm } from './arm.js';
import { J, LONG_FINGERS, FINGER_DATA, THUMB_DATA } from '../xr/syntheticHand.js';

// Bones: 0 palm, 1-3 thumb, 4-6 index, 7-9 middle, 10-12 ring, 13-15 pinky, 16 forearm, 17 wrist and 18 upper arm (glove only; robot arms live in arm.js)
const BONES = 19, FOREARM = 16, WRIST = 17, SHOULDER = 18, GONE = new THREE.Matrix4().makeScale(0, 0, 0);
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
  // Jacket sleeve: along -Z from the elbow to the wrist, nominal 0.262 m, slightly flattened, with folds where cloth gathers
  b.setBone(FOREARM);
  const L = 0.262, ring = (r, z) => [r, z], sleeve = (list, o, seg = 24) => { const g = lathe(list.map(([r, z]) => [r, -z]), seg); smoothNormals(g, 62); b.add(g, { ...o, rot: [-Math.PI / 2, 0, 0], scale: [1, 1, 0.86] }); };
  const folds = [[0, 0.052], [0.026, 0.05], [0.043, 0.038], [0.052, 0.016], [0.0555, -0.01]]; for (let i = 0; i <= 16; i++) { const t = i / 16; folds.push(ring(0.056 - t * 0.0125 + Math.sin(t * 21) * 0.0011 * (0.4 + t), -0.03 - t * (L - 0.095))); }
  sleeve(folds, cloth);
  sleeve([[0.0535, -0.05], [0.0562, -0.052], [0.0552, -0.066], [0.0525, -0.068]], pale); // reflective band
  sleeve([[0.04, -0.186], [0.0455, -0.188], [0.0462, -0.194], [0.0452, -0.212], [0.0445, -0.214], [0.036, -0.215]], yellow);
  sleeve([[0.036, -0.206], [0.0425, -0.212], [0.0432, -0.222], [0.0418, -0.236], [0.0388, -0.243], [0.03, -0.246]], dark);
  b.box([0.03, 0.005, 0.03], [0, 0.0405, -0.145], { ...dark, bevel: 0.002 }); b.box([0.022, 0.002, 0.022], [0, 0.0436, -0.145], { color: 0x39c6ff, emissive: 0.35, bevel: 0.0006 }); // wrist computer
  b.setBone(SHOULDER); // along -Z from the shoulder to the elbow, nominal 0.29 m; the round end sits inside the forearm's
  { const up = [[0, 0.058], [0.03, 0.051], [0.051, 0.03], [0.058, 0]]; for (let i = 0; i <= 14; i++) { const t = i / 14; up.push([0.059 - t * 0.005 + Math.sin(t * 17) * 0.0012, -t * 0.262]); } up.push([0.05, -0.29], [0.04, -0.315], [0.022, -0.332], [0, -0.338]); sleeve(up, cloth); }
  sleeve([[0.05, -0.236], [0.0605, -0.24], [0.0615, -0.252], [0.0605, -0.33], [0.05, -0.336]].map(([r, z]) => [r * 0.985, z * 0.98 + 0.02]), dark); // elbow pad
  b.setBone(WRIST); // a soft gaiter centred on the wrist joint closes the glove at every angle
  { const p = []; for (let i = 0; i <= 14; i++) { const a = Math.PI * (0.04 + 0.92 * i / 14); p.push([Math.sin(a) * (0.034 + (i % 2 ? 0.0012 : -0.0008)), Math.cos(a) * 0.034]); } const g = lathe(p.reverse(), 22); smoothNormals(g, 80); b.add(g, { ...dark, rot: [-Math.PI / 2, 0, 0], scale: [1, 1, 0.8] }); }
  return b.build({ skinned: true });
}

/** Giant hydraulic hand. Authored at human scale, drawn at robot scale. */
function robotGeometry(m) {
  const b = new Builder();
  const dark = { color: 0x1a1c20, rough: 0.5, metal: 0.65 }, steel = { color: 0x8d9399, rough: 0.26, metal: 0.95 }, brass = { color: 0xa8792c, rough: 0.3, metal: 0.9 };
  const yellow = { color: 0xe0930c, rough: 0.4, metal: 0.2 }, pale = { color: 0xd4d8da, rough: 0.42, metal: 0.12 }, rubber = { color: 0x0c0d0f, rough: 0.95, metal: 0 };
  const orange = { color: 0xff5a12, emissive: 0.45, rough: 0.4, metal: 0 }, cyan = { color: 0x39c6ff, emissive: 0.8, metal: 0 };
  const across = [0, 0, Math.PI / 2], along = [Math.PI / 2, 0, 0];
  b.setBone(0);
  b.group([0, 0, 0], [0, 0, 0], [m, 1, 1], () => {
    b.box([0.084, 0.032, 0.076], [0.004, -0.004, -0.051], { ...dark, bevel: 0.006 });
    // layered back plates with a vented power cell
    b.box([0.078, 0.011, 0.036], [0.004, 0.0165, -0.071], { ...pale, bevel: 0.004, top: [0.92, 0.8, 0, 0.002] });
    b.box([0.066, 0.013, 0.03], [0.004, 0.0165, -0.036], { ...yellow, bevel: 0.004, top: [0.86, 0.8, 0, 0] });
    b.box([0.042, 0.005, 0.02], [0.004, 0.0238, -0.0705], { ...dark, bevel: 0.0015 });
    for (let i = 0; i < 4; i++) b.box([0.0055, 0.0032, 0.014], [-0.0105 + i * 0.0097, 0.0262, -0.0705], { ...cyan, bevel: 0 });
    b.box([0.03, 0.0035, 0.014], [0.004, 0.0238, -0.036], { ...dark, bevel: 0.001, pattern: P.VENT, uv: 9 });
    for (const [x, z] of [[-0.028, -0.058], [0.036, -0.058], [-0.026, -0.084], [0.034, -0.084]]) b.add(cyl(0.0026, 0.003, 6, { bevel: 0.0006 }), { ...steel, pos: [x, 0.0232, z] });
    b.box([0.012, 0.018, 0.062], [0.0475, 0, -0.05], { ...yellow, bevel: 0.003 }); b.box([0.004, 0.009, 0.04], [0.0545, 0, -0.05], { ...dark, bevel: 0.001 });
    // thumb root: a proper swivel joint
    b.box([0.03, 0.028, 0.046], [-0.034, -0.009, -0.034], { ...dark, bevel: 0.005, rot: [0, 0.45, 0] }); b.add(cyl(0.0165, 0.03, 16, { bevel: 0.002 }), { ...steel, pos: [-0.03, -0.007, -0.028] }); b.add(cyl(0.0115, 0.034, 16, { bevel: 0.002 }), { ...yellow, pos: [-0.03, -0.007, -0.028] });
    // palm: pads around the repulsor
    b.add(cyl(0.0205, 0.009, 24, { bevel: 0.002 }), { ...steel, pos: [0.004, -0.0205, -0.052] }); b.add(cyl(0.0165, 0.0115, 24, { bevel: 0.001 }), { ...rubber, pos: [0.004, -0.0205, -0.052] }); b.add(cyl(0.0128, 0.0135, 24, { bevel: 0 }), { color: 0x39c6ff, emissive: 0.9, metal: 0, pattern: P.EYE, uv: 1 / 0.0128, pos: [0.004, -0.0205, -0.052], rot: [Math.PI, 0, 0] });
    for (const [x, z, w, d] of [[0.036, -0.05, 0.016, 0.05], [0.004, -0.0825, 0.052, 0.011], [-0.024, -0.062, 0.013, 0.026]]) b.box([w, 0.006, d], [x, -0.021, z], { ...rubber, bevel: 0.002 });
    // knuckle bar
    b.add(cyl(0.0088, 0.082, 14, { bevel: 0.002 }), { ...dark, pos: [0.004, 0.002, -0.0885], rot: across });
    for (let f = 0; f < 4; f++) { b.add(cyl(0.0118, 0.0165, 14, { bevel: 0.0016 }), { ...steel, pos: [FINGER_DATA[f].prox[0], 0.002, FINGER_DATA[f].prox[2] + 0.004], rot: across }); b.box([0.0145, 0.008, 0.017], [FINGER_DATA[f].prox[0], 0.0135, FINGER_DATA[f].prox[2] + 0.006], { ...yellow, bevel: 0.003 }); }
  });
  for (const [bone, , , len] of SEGMENTS) {
    b.setBone(bone);
    const thumb = bone < 4, s = thumb ? bone - 1 : (bone - 4) % 3, w = thumb ? 0.021 : bone > 12 ? 0.0165 : 0.019;
    // hinge: fork, pin and caps
    b.add(cyl(w * 0.5, w * 0.94, 16, { bevel: 0.0012 }), { ...steel, rot: across }); b.add(cyl(w * 0.34, w * 1.12, 12, { bevel: 0.001 }), { ...brass, rot: across });
    b.box([w * 0.62, w * 0.62, len * 0.92], [0, -w * 0.02, -len * 0.5], { ...dark, bevel: 0.002 });
    for (const x of [-1, 1]) b.box([w * 0.14, w * 0.66, len * 0.5], [x * w * 0.42, 0, -len * 0.3], { ...steel, bevel: 0.0012 });
    b.box([w * 1.02, w * 0.56, len * 0.6], [0, w * 0.3, -len * 0.55], { ...(s === 1 ? yellow : s === 0 ? pale : dark), bevel: 0.0034, top: [0.78, 0.86, 0, 0] });
    b.rod([0, -w * 0.42, -len * 0.16], [0, -w * 0.42, -len * 0.84], w * 0.12, { ...steel, seg: 8 }); // tendon ram
    if (s < 2) b.box([w * 0.7, 0.004, len * 0.36], [0, -w * 0.46, -len * 0.55], { ...rubber, bevel: 0.001 });
    if (s === 1) b.box([w * 0.3, 0.0026, len * 0.32], [0, w * 0.585, -len * 0.55], { ...orange, bevel: 0 });
    if (s === 2) { b.box([w * 0.98, w * 0.92, len * 0.52], [0, 0, -len * 0.7], { ...yellow, bevel: 0.0042 }); b.box([w * 0.72, 0.004, len * 0.38], [0, -w * 0.47, -len * 0.7], { ...rubber, bevel: 0.001 }); b.box([w * 0.5, 0.0022, len * 0.24], [0, w * 0.47, -len * 0.7], { ...dark, bevel: 0.0006 }); }
  }
  return b.build({ skinned: true });
}

const V = () => new THREE.Vector3(), _a = V(), _b = V(), _u = V(), _s = V(), _d = V(), _f = V(), _q = new THREE.Quaternion(), _qi = new THREE.Quaternion();
const PALM = Math.hypot(...FINGER_DATA[1].prox); // wrist to middle knuckle on the modelled hand

export class HandRig {
  /** kind: 'glove' | 'robot'. arm: { geometry, material } adds the robot's arm behind a robot hand. */
  constructor(kind, handedness, material, arm = null) {
    this.side = handedness === 'left' ? -1 : 1;
    this.kind = kind;
    this.skeleton = createRigidSkeleton(BONES);
    this.mesh = createRigidMesh(kind === 'glove' ? gloveGeometry(this.side) : robotGeometry(this.side), material, this.skeleton);
    this.arm = arm ? new PilotArm(this.side, arm.geometry, arm.material) : null;
    this.size = 1; // the pilot's hand compared with the modelled one, learned while playing
  }

  /** Glove: drawn exactly over the tracked hand, at the pilot's own hand size. body: the solved arm (dir, elbow, shoulder), or null for a guide hand. */
  update(joints, wrist, body = null) {
    const bones = this.skeleton.bones, p = joints.pos, q = joints.quat, W = bones[0].matrixWorld;
    const measured = p[J.MIDDLE[1]].distanceTo(p[0]) / PALM; if (measured > 0.7 && measured < 1.4) this.size += (measured - this.size) * 0.04;
    const k = this.size; W.compose(wrist, q[0], _s.set(k, k, k));
    for (const [bone, ja, jb, len] of SEGMENTS) {
      _a.subVectors(p[ja], p[0]).add(wrist); _b.subVectors(p[jb], p[0]).add(wrist); _u.set(0, 1, 0).applyQuaternion(q[ja]);
      const e = segmentMatrix(bones[bone].matrixWorld, _a, _b, _u, len).elements; for (let i = 0; i < 8; i++) e[i] *= k; // thickness follows the hand, length follows the joints
    }
    _f.set(0, 0, -1).applyQuaternion(q[0]); _d.copy(body ? body.dir : _f); _u.set(0, 1, 0).applyQuaternion(q[0]);
    _a.copy(wrist).addScaledVector(_d, -0.262 * k); this.place(bones[FOREARM], _a, _d, _u, k); this.place(bones[WRIST], wrist, _b.addVectors(_d, _f), _u, k);
    if (body) segmentMatrix(bones[SHOULDER].matrixWorld, body.shoulder, _a, _u.set(0, 0.6, 1), 0.29); else bones[SHOULDER].matrixWorld.copy(GONE);
  }
  place(bone, at, dir, up, k) { _b.copy(at).add(dir); segmentMatrix(bone.matrixWorld, at, _b, up); const e = bone.matrixWorld.elements; for (let i = 0; i < 12; i++) e[i] *= k; }

  /**
   * Robot hand: the pilot's finger directions on the robot's own finger lengths, so knuckles and joints always stay together, whatever the pilot's hand size.
   * quat: hand orientation to draw; shoulder, dir: where the arm starts and which way the forearm points.
   */
  drive(joints, wrist, quat, scale, shoulder, dir) {
    const bones = this.skeleton.bones, p = joints.pos, q = joints.quat, s = this.side; bones[0].matrixWorld.compose(wrist, quat, _s.set(scale, scale, scale));
    _q.copy(quat).multiply(_qi.copy(q[0]).invert()); // from the tracked hand to the drawn hand
    for (const [bone, ja, jb, len] of SEGMENTS) {
      const first = (bone - 1) % 3 === 0, base = bone < 4 ? THUMB_DATA.meta : FINGER_DATA[((bone - 4) / 3) | 0].prox;
      if (first) _a.set(base[0] * s, base[1], base[2]).multiplyScalar(scale).applyQuaternion(quat).add(wrist); else _a.copy(_b);
      _d.subVectors(p[jb], p[ja]).normalize().applyQuaternion(_q); _b.copy(_a).addScaledVector(_d, len * scale); _u.set(0, 1, 0).applyQuaternion(q[ja]).applyQuaternion(_q);
      const e = segmentMatrix(bones[bone].matrixWorld, _a, _b, _u).elements; for (let i = 0; i < 12; i++) e[i] *= scale;
    }
    this.arm?.update(shoulder, wrist, quat, dir);
  }
}
