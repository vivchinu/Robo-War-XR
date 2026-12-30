// Parametric 25-joint hand in the WebXR joint layout.
// Used for the holographic guide hands, desktop play and controller fallback.
// Wrist frame follows the WebXR spec: -Z along the fingers, +Y out of the back of the hand.
import { Vector3, Quaternion } from 'three';

export const JOINT_NAMES = [
  'wrist',
  'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip',
  'index-finger-metacarpal', 'index-finger-phalanx-proximal', 'index-finger-phalanx-intermediate', 'index-finger-phalanx-distal', 'index-finger-tip',
  'middle-finger-metacarpal', 'middle-finger-phalanx-proximal', 'middle-finger-phalanx-intermediate', 'middle-finger-phalanx-distal', 'middle-finger-tip',
  'ring-finger-metacarpal', 'ring-finger-phalanx-proximal', 'ring-finger-phalanx-intermediate', 'ring-finger-phalanx-distal', 'ring-finger-tip',
  'pinky-finger-metacarpal', 'pinky-finger-phalanx-proximal', 'pinky-finger-phalanx-intermediate', 'pinky-finger-phalanx-distal', 'pinky-finger-tip',
];

export const J = {
  WRIST: 0,
  THUMB: [1, 2, 3, 4],
  INDEX: [5, 6, 7, 8, 9],
  MIDDLE: [10, 11, 12, 13, 14],
  RING: [15, 16, 17, 18, 19],
  PINKY: [20, 21, 22, 23, 24],
};
export const LONG_FINGERS = [J.INDEX, J.MIDDLE, J.RING, J.PINKY];

// Right hand, metres. The left hand mirrors x.
export const FINGER_DATA = [
  { meta: [-0.022, 0.0, -0.035], prox: [-0.027, 0.004, -0.096], len: [0.038, 0.024, 0.022], spread: 0.14 },
  { meta: [-0.004, 0.001, -0.034], prox: [-0.004, 0.006, -0.096], len: [0.043, 0.028, 0.024], spread: 0.02 },
  { meta: [0.012, 0.0, -0.033], prox: [0.016, 0.003, -0.089], len: [0.039, 0.026, 0.024], spread: -0.1 },
  { meta: [0.024, -0.004, -0.032], prox: [0.034, -0.002, -0.079], len: [0.031, 0.019, 0.021], spread: -0.24 },
];
export const THUMB_DATA = { meta: [-0.024, -0.012, -0.028], len: [0.044, 0.034, 0.027] };

const CURL_ANGLES = [1.38, 1.75, 1.05]; // radians at full curl: proximal, intermediate, distal

export const POSES = {
  relaxed: { curl: [0.25, 0.2, 0.25, 0.3, 0.34], spread: 0.3 },
  open: { curl: [0, 0.02, 0.02, 0.02, 0.03], spread: 1 },
  fist: { curl: [1, 1, 1, 1, 1], spread: 0 },
  point: { curl: [0.8, 0.02, 1, 1, 1], spread: 0 },
  claw: { curl: [0.2, 0.42, 0.42, 0.42, 0.42], spread: 1 },
};

export function lerpPose(a, b, t, out = { curl: [0, 0, 0, 0, 0], spread: 0 }) {
  for (let i = 0; i < 5; i++) out.curl[i] = a.curl[i] + (b.curl[i] - a.curl[i]) * t;
  out.spread = a.spread + (b.spread - a.spread) * t;
  return out;
}

export function createJointSet() {
  return {
    pos: Array.from({ length: 25 }, () => new Vector3()),
    quat: Array.from({ length: 25 }, () => new Quaternion()),
  };
}

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), FWD = new Vector3(0, 0, -1);
const _q = new Quaternion(), _q2 = new Quaternion(), _p = new Vector3(), _d = new Vector3();

// Thumb bone directions (right hand) for an open hand and for a fist.
const THUMB_OPEN = [[-0.62, -0.18, -0.76], [-0.5, -0.1, -0.86], [-0.42, -0.06, -0.9]];
const THUMB_FIST = [[-0.42, -0.5, -0.76], [0.34, -0.62, -0.7], [0.93, -0.22, -0.28]];

/** Writes joint positions/orientations into `out` = {pos[25], quat[25]}. */
export function poseHand(out, handedness, wristPos, wristQuat, pose, scale = 1) {
  const m = handedness === 'left' ? -1 : 1;
  out.pos[0].copy(wristPos);
  out.quat[0].copy(wristQuat);
  const place = (j, local, localQuat) => {
    out.pos[j].copy(local).multiplyScalar(scale).applyQuaternion(wristQuat).add(wristPos);
    out.quat[j].copy(wristQuat).multiply(localQuat);
  };

  for (let f = 0; f < 4; f++) {
    const data = FINGER_DATA[f], ids = LONG_FINGERS[f], curl = pose.curl[f + 1];
    _p.set(data.meta[0] * m, data.meta[1], data.meta[2]);
    _d.set(data.prox[0] * m, data.prox[1], data.prox[2]).sub(_p).normalize();
    _q.setFromUnitVectors(FWD, _d);
    place(ids[0], _p, _q);
    _p.set(data.prox[0] * m, data.prox[1], data.prox[2]);
    _q.setFromAxisAngle(Y, data.spread * pose.spread * m);
    for (let s = 0; s < 3; s++) {
      _q.multiply(_q2.setFromAxisAngle(X, -CURL_ANGLES[s] * curl));
      place(ids[s + 1], _p, _q);
      _p.add(_d.copy(FWD).applyQuaternion(_q).multiplyScalar(data.len[s]));
    }
    place(ids[4], _p, _q);
  }

  _p.set(THUMB_DATA.meta[0] * m, THUMB_DATA.meta[1], THUMB_DATA.meta[2]);
  const t = pose.curl[0];
  for (let s = 0; s < 3; s++) {
    const a = THUMB_OPEN[s], b = THUMB_FIST[s];
    _d.set((a[0] + (b[0] - a[0]) * t) * m, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t).normalize();
    _q.setFromUnitVectors(FWD, _d);
    place(J.THUMB[s], _p, _q);
    _p.addScaledVector(_d, THUMB_DATA.len[s]);
  }
  place(J.THUMB[3], _p, _q);
  return out;
}
