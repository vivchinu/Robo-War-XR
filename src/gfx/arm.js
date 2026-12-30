// KUMA arms. PilotArm: the player's robot arm, solved from shoulder to hand. ServiceArm: joint-driven, used in the yard and the cockpit.
import * as THREE from 'three/webgpu';
import { createRigidMesh, createRigidSkeleton, solveIK } from './mech.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), COUNT = 8;
const AXIS_Z = -1.5; // centre line of the wrist, in the model's bind space; every hinge pivots on it
const BIND = { core: V(-10.11, 6.38, AXIS_Z), elbow: V(2.53, -2.64, AXIS_Z), short: V(-12.47, -12.16, AXIS_Z), hand: V(-19.18, -12.09, AXIS_Z) };
export const ARM_SCALE = 0.11;
const UPPER = BIND.core.distanceTo(BIND.elbow) * ARM_SCALE, FORE = BIND.elbow.distanceTo(BIND.short) * ARM_SCALE, LINK = BIND.short.distanceTo(BIND.hand) * ARM_SCALE;
export const ARM_REACH = UPPER + FORE + LINK;
const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);

const mirrored = new WeakMap();
/** Left-hand copy of a geometry, mirrored across the arm's hinge axis. */
function mirrorZ(g) {
  if (mirrored.has(g)) return mirrored.get(g);
  const m = g.clone(), P = m.attributes.position, N = m.attributes.normal, I = m.index;
  for (let i = 0; i < P.count; i++) { P.setZ(i, 2 * AXIS_Z - P.getZ(i)); N.setZ(i, -N.getZ(i)); }
  for (let i = 0; i < I.count; i += 3) { const a = I.getX(i + 1); I.setX(i + 1, I.getX(i + 2)); I.setX(i + 2, a); }
  mirrored.set(g, m); return m;
}

const _x = V(), _y = V(), _z = V(), _m = new THREE.Matrix4();
/** Frame at `o` with X along `f` and Z as close to `hinge` as possible. */
function frame(out, o, f, hinge, scale = 1) {
  _x.copy(f).normalize(); _z.copy(hinge).addScaledVector(_x, -hinge.dot(_x)).normalize(); _y.crossVectors(_z, _x);
  return out.makeBasis(_x, _y, _z).scale(V(scale, scale, scale)).setPosition(o);
}
const bindInverse = (o, to) => frame(new THREE.Matrix4(), o, V().subVectors(to, o), V(0, 0, 1)).invert();
const INV = { upper: bindInverse(BIND.core, BIND.elbow), fore: bindInverse(BIND.elbow, BIND.short), link: bindInverse(BIND.short, BIND.hand), mount: new THREE.Matrix4().setPosition(BIND.core).invert() };

const _sh = V(), _wa = V(), _u = V(), _f = V(), _n = V(), _d = V(), _back = V(), _pole = V(), _base = V();
export class PilotArm {
  constructor(side, geometry, material, scale = ARM_SCALE) {
    this.side = side; this.scale = scale; this.k = scale / ARM_SCALE; this.skeleton = createRigidSkeleton(COUNT);
    this.mesh = createRigidMesh(side < 0 ? mirrorZ(geometry) : geometry, material, this.skeleton);
    this.elbow = V(); this.wrist = V(); this.hinge = V(-side, 0, 0); this.link = V(0, 0, 1);
    this.high = 1; // 1: elbows high and wide, so the pilot sees them work. 0: hanging naturally, for views from outside
  }
  /** shoulder, hand: positions; quat: hand orientation. The last link follows the hand like a real wrist, so the arm never looks glued on. */
  update(shoulder, hand, quat) {
    const s = this.side, b = this.skeleton.bones, S = this.scale, k = this.k;
    _back.set(0, 0, 1).applyQuaternion(quat); _d.copy(shoulder).add(_pole.set(s * (0.7 + 0.6 * this.high), -0.9 + 1.85 * this.high, 0.35 - 0.7 * this.high)).sub(hand).normalize();
    _d.multiplyScalar(0.85).addScaledVector(_back, 0.5).normalize(); this.link.lerp(_d, 0.5).normalize();
    _wa.copy(hand).addScaledVector(this.link, LINK * k);
    solveIK(shoulder, _wa, UPPER * k, FORE * k, _pole.set(s, -0.75 + 0.87 * this.high, 0.55 - 0.25 * this.high), this.elbow); this.wrist.copy(_wa);
    _u.subVectors(this.elbow, shoulder); _f.subVectors(_wa, this.elbow); _n.crossVectors(_f, _u); // the bind pose bends about -Z
    if (_n.lengthSq() > 1e-4) this.hinge.lerp(_n.normalize(), 0.6).normalize();
    b[2].matrixWorld.multiplyMatrices(frame(_m, shoulder, _u, this.hinge, S), INV.upper); b[3].matrixWorld.copy(b[2].matrixWorld);
    b[4].matrixWorld.multiplyMatrices(frame(_m, this.elbow, _f, this.hinge, S), INV.fore);
    b[5].matrixWorld.multiplyMatrices(frame(_m, _wa, _d.subVectors(hand, _wa), this.hinge, S), INV.link);
    // Mount: the bracket swings to face the arm while its base stays bolted to the hull behind the pilot
    _y.set(-s * 0.3, 0.1, 1).normalize(); _z.copy(this.hinge).addScaledVector(_y, -this.hinge.dot(_y)).normalize(); _x.crossVectors(_y, _z);
    _m.makeBasis(_x, _y, _z).scale(_base.set(S, S, S)).setPosition(shoulder); b[1].matrixWorld.multiplyMatrices(_m, INV.mount); b[0].matrixWorld.copy(b[1].matrixWorld);
    b[6].matrixWorld.copy(HIDE); b[7].matrixWorld.copy(HIDE); // the tool head is replaced by the robot hand
  }
}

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
const _p = V(), _a = V(), _t = V(), _g = V(), _r = new THREE.Matrix4(), _q = new THREE.Quaternion();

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
