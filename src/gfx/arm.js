// Robot arms. PilotArm: the player's own arm, modelled in Blender (art/blender/arm.py). ServiceArm: the KUMA industrial arm used in the yard and the cockpit.
import * as THREE from 'three/webgpu';
import { createRigidMesh, createRigidSkeleton, solveIK } from './mech.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), COUNT = 8;
// Bones of the pilot arm, in the order art/blender/arm.py numbers them
const B = { MOUNT: 0, UPPER: 1, STAGE: 2, RAM: 3, FORE: 4, CUFF: 5, BALL: 6, HAND: 7, WRIST_RAMS: [[8, 9], [10, 11]], ELBOW_RAM: [12, 13] }, ARM_BONES = 14;
export const FORE_LENGTH = 1.36;
const UPPER_REST = 1.45, SLEEVE = 0.99, HOUSING = 0.36; // natural upper arm; where the sleeve ends; how far the elbow housing reaches back
const UP = V(0, 1, 0.9).normalize(); // keeps the forearm's top plate facing the pilot at every angle, with no direction where it could flip
const WRIST_FROM = [V(0.189, 0.135, 0.27), V(-0.189, 0.135, 0.27)], WRIST_TO = [V(0.106, 0.156, -0.105), V(-0.106, 0.156, -0.105)], ELBOW_FROM = V(0, -0.19, 0.3), ELBOW_TO = V(0, -0.235, -0.44);

const _x = V(), _y = V(), _z = V(), _a = V(), _b = V(), _f = V(), _u = V(), _fwd = V(), _side = V(), _e = V(), _t = V();
/** Frame at `o` with -Z along `dir` and X as close to `side` as possible. */
function frame(out, o, dir, side, k) {
  _z.copy(dir).normalize().negate(); _x.copy(side).addScaledVector(_z, -side.dot(_z)); if (_x.lengthSq() < 1e-6) _x.set(1, 0, 0).addScaledVector(_z, -_z.x);
  _x.normalize(); _y.crossVectors(_z, _x); return out.makeBasis(_x.multiplyScalar(k), _y.multiplyScalar(k), _z.multiplyScalar(k)).setPosition(o);
}

export class PilotArm {
  /** k: size, 1 for the arm the pilot sees. */
  constructor(side, geometry, material, k = 1) {
    this.side = side; this.k = k; this.skeleton = createRigidSkeleton(ARM_BONES); this.mesh = createRigidMesh(geometry, material, this.skeleton);
    this.elbow = V(); this.out = V(side, 0, 0);
  }
  /**
   * shoulder, wrist: positions; quat: hand orientation; dir: which way the forearm points (elbow to wrist), taken from the pilot's own arm.
   * The forearm always ends exactly at the wrist and a ball joint fills the bend, so hand and arm can never separate: the upper arm extends to make up any distance.
   */
  update(shoulder, wrist, quat, dir = null) {
    const s = this.side, k = this.k, L = FORE_LENGTH * k, b = this.skeleton.bones, E = this.elbow;
    if (dir) {
      E.copy(wrist).addScaledVector(dir, -L);
      for (let i = 0; i < 2; i++) { // keep the elbow outside the cab
        const t = THREE.MathUtils.smoothstep(E.z, -1.25, -0.8); E.x = s * Math.max(s * E.x, 1.12 * t); if (E.z > -0.8) E.y = Math.min(E.y, -0.75);
        E.sub(wrist).setLength(L).add(wrist);
      }
    } else solveIK(shoulder, _t.copy(wrist), UPPER_REST * k, L, _e.set(s, -0.75, 0.55), E), E.sub(wrist).setLength(L).add(wrist);
    _f.subVectors(wrist, E).normalize(); _u.subVectors(E, shoulder); const D = _u.length(); _u.divideScalar(D || 1);
    _side.crossVectors(_f, UP);
    const F = frame(b[B.FORE].matrixWorld, E, _f, _side, k); _side.setFromMatrixColumn(F, 0).normalize();
    const top = frame(b[B.UPPER].matrixWorld, shoulder, _u, _side, k); b[B.RAM].matrixWorld.copy(top).setPosition(E);
    const stage = Math.max(SLEEVE * k, (SLEEVE * k + D - HOUSING * k) / 2); b[B.STAGE].matrixWorld.copy(top).setPosition(_a.copy(shoulder).addScaledVector(_u, stage));
    // Wrist: the cuff rolls with the hand, the ball turns half way, the flange is the hand
    _side.set(1, 0, 0).applyQuaternion(quat); _fwd.set(0, 0, -1).applyQuaternion(quat);
    const cuff = frame(b[B.CUFF].matrixWorld, wrist, _f, _side, k); frame(b[B.BALL].matrixWorld, wrist, _a.addVectors(_f, _fwd), _side, k);
    const hand = b[B.HAND].matrixWorld.compose(wrist, quat, _t.set(k, k, k));
    B.WRIST_RAMS.forEach(([o, i], n) => this.ram(b[o], b[i], _a.copy(WRIST_FROM[n]).applyMatrix4(cuff), _b.copy(WRIST_TO[n]).applyMatrix4(hand)));
    this.ram(b[B.ELBOW_RAM[0]], b[B.ELBOW_RAM[1]], _a.copy(ELBOW_FROM).applyMatrix4(b[B.RAM].matrixWorld), _b.copy(ELBOW_TO).applyMatrix4(F));
    // Mount: bolted to the hull, facing out
    frame(b[B.MOUNT].matrixWorld, shoulder, _t.set(s * 0.55, -0.05, -1), _e.set(1, 0, 0), k);
  }
  /** Points a hydraulic ram from a to b. Both halves share its direction. */
  ram(outer, inner, a, b) { _t.subVectors(b, a); frame(outer.matrixWorld, a, _t, _e.set(1, 0.2, 0), this.k); inner.matrixWorld.copy(outer.matrixWorld).setPosition(b); }
}

const AXIS_Z = -1.5; // centre line of the KUMA arm's wrist in its bind space
// Joints of the full arm: bone, axis, pivot, limits (radians from the bind pose)
const JOINTS = [
  { bone: 1, axis: V(0, 1, 0), at: V(-8.67, 13.1, 0.08), lim: [-3, 3] },
  { bone: 2, axis: V(0, 0, 1), at: V(-10.11, 6.38, 0.08), lim: [-1.1, 1.5] },
  { bone: 3, axis: V(0, 1, 0), at: V(-2.74, 0.51, -0.51), lim: [-1.6, 1.6] },
  { bone: 4, axis: V(0, 0, 1), at: V(2.53, -2.64, -0.51), lim: [-1.0, 1.9] },
  { bone: 5, axis: V(0, 0, 1), at: V(-12.47, -12.16, AXIS_Z), lim: [-1.6, 1.6] },
  { bone: 6, axis: V(1, 0, 0), at: V(-19.18, -12.09, AXIS_Z), lim: [-3, 3] },
  { bone: 7, axis: V(0, 0, 1), at: V(-24.13, -12.08, AXIS_Z), lim: [-1.4, 1.4] },
];
const TIP = V(-26.4, -12.08, AXIS_Z), TOP = V(-8.67, 17.14, 0.08);
const _p = V(), _g = V(), _r = new THREE.Matrix4();

export class ServiceArm {
  /** root: Matrix4 placing the arm. The base plate sits at the root's origin and hangs along -Y. */
  constructor(geometry, material, root, scale) {
    this.skeleton = createRigidSkeleton(COUNT); this.mesh = createRigidMesh(geometry, material, this.skeleton);
    this.root = new THREE.Matrix4(); this.setRoot(root, scale); this.angles = JOINTS.map(() => 0); this.goal = JOINTS.map(() => 0); this.tip = V(); this.tipMatrix = new THREE.Matrix4(); this.world = JOINTS.map(() => new THREE.Matrix4());
    this.speed = 1.2; this.solve();
  }
  setRoot(root, scale) { this.root.copy(root).scale(V(scale, scale, scale)).multiply(new THREE.Matrix4().setPosition(-TOP.x, -TOP.y, -TOP.z)); }
  solve() {
    const b = this.skeleton.bones; let parent = this.root; b[0].matrixWorld.copy(parent);
    JOINTS.forEach((j, i) => {
      _r.makeRotationAxis(j.axis, this.angles[i]); _p.copy(j.at).applyMatrix4(_r).negate().add(j.at); _r.setPosition(_p);
      this.world[i].multiplyMatrices(parent, _r); parent = this.world[i]; b[j.bone].matrixWorld.copy(parent);
    });
    this.tip.copy(TIP).applyMatrix4(parent); this.tipMatrix.copy(parent);
  }
  /** Cyclic coordinate descent toward a point; joints turn no faster than `speed`, which gives the servo feel. */
  reach(target, dt, passes = 3) {
    const max = this.speed * dt;
    for (let k = 0; k < passes; k++) for (let i = 4; i >= 0; i--) {
      const j = JOINTS[i]; _p.copy(j.at).applyMatrix4(this.world[i]); _a.copy(j.axis).transformDirection(this.world[i]);
      _t.subVectors(this.tip, _p); _g.subVectors(target, _p); _t.addScaledVector(_a, -_t.dot(_a)); _g.addScaledVector(_a, -_g.dot(_a)); if (_t.lengthSq() < 1e-6 || _g.lengthSq() < 1e-6) continue;
      const ang = Math.atan2(_x.crossVectors(_t, _g).dot(_a), _t.dot(_g)) * 0.6;
      this.angles[i] = THREE.MathUtils.clamp(this.angles[i] + THREE.MathUtils.clamp(ang, -max / passes, max / passes), ...j.lim); this.solve();
    }
    return this.tip.distanceTo(target);
  }
  /** Moves the joints toward set angles with eased servos. */
  moveTo(angles, dt, rate = 3) { for (let i = 0; i < angles.length; i++) this.angles[i] = THREE.MathUtils.damp(this.angles[i], angles[i], rate, dt); this.solve(); }
}
