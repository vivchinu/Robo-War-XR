// Gesture recognition on raw joint positions. Pure logic (no DOM, no renderer) so it is unit-tested.
// All positions are in "pilot space": origin = the pilot's calibrated eye point, -Z forward, +Y up, metres.
import { Vector3, Quaternion } from 'three';
import { J, LONG_FINGERS } from './syntheticHand.js';

export const TUNING = {
  fistOn: 0.6, fistOff: 0.45,
  openOn: 0.26, openOff: 0.38,
  pinchOn: 0.022, pinchOff: 0.035,
  punchSpeed: 0.95,      // m/s of real hand speed, away from the body
  punchRearm: 0.35,
  palmForward: 0.55,     // cos of palm normal vs forward
  pushSpeed: 0.6,        // m/s forward to fire a charged blast
  chargeTime: 0.55,
  guardUp: -0.24,        // wrist height relative to the eyes
  guardSide: 0.34,
  guardDepth: 0.46,
  leanX: 0.13,
  duckY: -0.15,
  grabReach: 0.42,       // palm this far in front of the eyes to target a car
  grabAim: 0.18,         // seconds the open hand must stay on the car
  grabSpeed: 1.1,        // closing faster than this is a punch, not a grab
  overdriveReach: 0.36,
  overdriveHold: 0.55,
};

const _a = new Vector3(), _b = new Vector3();
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function bend(p, i0, i1, i2) {
  _a.subVectors(p[i1], p[i0]);
  _b.subVectors(p[i2], p[i1]);
  const d = _a.length() * _b.length();
  return d < 1e-9 ? 0 : Math.acos(Math.min(1, Math.max(-1, _a.dot(_b) / d)));
}

/** 0 = straight finger, 1 = fully curled. Uses joint angles, so hand size does not matter. */
export function fingerCurl(p, ids) {
  const sum = bend(p, ids[0], ids[1], ids[2]) + bend(p, ids[1], ids[2], ids[3]) + bend(p, ids[2], ids[3], ids[4]);
  return clamp01((sum - 0.3) / 3.1);
}

/** Unit vector pointing out of the palm. Works from positions so it is identical for all runtimes. */
export function palmNormal(p, handedness, out) {
  _a.subVectors(p[J.INDEX[1]], p[0]);
  _b.subVectors(p[J.PINKY[1]], p[0]);
  out.crossVectors(_a, _b);
  if (handedness === 'left') out.negate();
  return out.normalize();
}

export function createHandState(handedness) {
  return {
    handedness,
    side: handedness === 'left' ? -1 : 1,
    tracked: false,
    lostFor: 99,
    source: 'none', // 'hand' | 'controller' | 'synthetic'
    pos: Array.from({ length: 25 }, () => new Vector3()),
    quat: Array.from({ length: 25 }, () => new Quaternion()),
    wrist: new Vector3(),
    palm: new Vector3(),
    velocity: new Vector3(),
    speed: 0,
    normal: new Vector3(0, -1, 0),
    fingers: new Vector3(0, 0, -1),
    curls: [0, 0, 0, 0],
    curl: 0.3,
    fist: false, wasFist: false,
    open: false,
    pinch: false,
    pointing: false,
    palmForward: false,
    charge: 0,
    _prev: new Vector3(), _hasPrev: false,
  };
}

/** Derives features from h.pos. Call once per frame after the joints were written. */
export function analyzeHand(h, dt, T = TUNING) {
  h.wasFist = h.fist;
  if (!h.tracked) {
    h.lostFor += dt;
    h._hasPrev = false;
    h.velocity.multiplyScalar(Math.exp(-dt * 6));
    h.speed = h.velocity.length();
    h.charge = Math.max(0, h.charge - dt * 2);
    h.palmForward = false;
    return h;
  }
  h.lostFor = 0;
  const p = h.pos;
  h.wrist.copy(p[0]);
  h.palm.copy(p[J.MIDDLE[0]]).add(p[J.MIDDLE[1]]).multiplyScalar(0.5);

  if (h._hasPrev && dt > 0) {
    _a.subVectors(h.palm, h._prev).divideScalar(dt);
    if (_a.length() < 12) h.velocity.lerp(_a, 1 - Math.exp(-dt * 38)); // ignore tracking teleports
  }
  h._prev.copy(h.palm);
  h._hasPrev = true;
  h.speed = h.velocity.length();

  let sum = 0;
  for (let i = 0; i < 4; i++) sum += h.curls[i] = fingerCurl(p, LONG_FINGERS[i]);
  h.curl = sum / 4;
  const closed = Math.min(h.curl, h.curls[0] + 0.2); // a pointing hand is not a fist
  h.fist = h.fist ? closed > T.fistOff : closed > T.fistOn;
  h.open = !h.fist && (h.open ? h.curl < T.openOff : h.curl < T.openOn);
  h.pointing = h.curls[0] < 0.35 && (h.curls[1] + h.curls[2] + h.curls[3]) / 3 > 0.5;
  const pinchGap = p[J.THUMB[3]].distanceTo(p[J.INDEX[4]]);
  h.pinch = !h.fist && (h.pinch ? pinchGap < T.pinchOff : pinchGap < T.pinchOn);

  palmNormal(p, h.handedness, h.normal);
  h.fingers.subVectors(p[J.MIDDLE[1]], p[0]).normalize();
  h.palmForward = h.open && -h.normal.z > T.palmForward && h.fingers.y > 0.25;

  if (h.palmForward) h.charge = Math.min(1, h.charge + dt / T.chargeTime);
  else h.charge = Math.max(0, h.charge - dt * 2.5);
  return h;
}

/** Boxing guard: both fists up, close to the face. */
export function isGuard(left, right, head, T = TUNING) {
  if (!left.tracked || !right.tracked) return false;
  for (const h of [left, right]) {
    if (h.open || h.curl < 0.4) return false;
    if (h.palm.y - head.y < T.guardUp) return false;
    if (Math.abs(h.palm.x - head.x) > T.guardSide) return false;
    const depth = head.z - h.palm.z;
    if (depth < 0.02 || depth > T.guardDepth) return false;
    if (h.speed > 1.6) return false;
  }
  return true;
}

/** Both open palms pushed out in front, side by side. */
export function isOverdrivePose(left, right, head, T = TUNING) {
  if (!left.tracked || !right.tracked || !left.palmForward || !right.palmForward) return false;
  if (head.z - left.palm.z < T.overdriveReach || head.z - right.palm.z < T.overdriveReach) return false;
  return left.palm.distanceTo(right.palm) < 0.42;
}

/** Edge-triggered per-hand events: 'punch' while a fist travels away from the body, 'blast' on a charged push. */
export class HandEvents {
  constructor() { this.armed = true; this.blastCooldown = 0; }

  update(h, head, dt, T = TUNING) {
    this.blastCooldown = Math.max(0, this.blastCooldown - dt);
    const out = { punching: false, punchSpeed: 0, blast: false, grabbed: h.fist && !h.wasFist, released: !h.fist && h.wasFist };
    // Speed directed away from the chest (a point below the eyes) covers straights, hooks and uppercuts.
    _a.set(head.x + h.side * 0.12, head.y - 0.25, head.z + 0.05);
    _b.subVectors(h.palm, _a).normalize();
    const outward = h.velocity.dot(_b), forward = -h.velocity.z;
    const strike = Math.max(outward, forward, h.speed * 0.8 * (forward > 0.2 ? 1 : 0));
    if (h.fist && strike > T.punchSpeed) { out.punching = true; out.punchSpeed = strike; }
    if (h.speed < T.punchRearm || forward < -0.3) this.armed = true;
    if (h.charge >= 1 && h.palmForward && forward > T.pushSpeed && this.blastCooldown === 0) {
      out.blast = true;
      h.charge = 0;
      this.blastCooldown = 0.5;
    }
    return out;
  }
}

/** One Euro filter for vectors: steady when still, no added lag when fast. */
export class OneEuroVec3 {
  constructor(minCutoff = 1.6, beta = 1.1, dCutoff = 1) {
    this.minCutoff = minCutoff; this.beta = beta; this.dCutoff = dCutoff;
    this.x = new Vector3(); this.dx = new Vector3(); this.ready = false;
  }
  reset() { this.ready = false; }
  filter(v, dt, out) {
    if (!this.ready || dt <= 0) { this.x.copy(v); this.dx.set(0, 0, 0); this.ready = true; return out.copy(v); }
    const alpha = (c) => { const r = 2 * Math.PI * c * dt; return r / (r + 1); };
    _a.subVectors(v, this.x).divideScalar(dt);
    this.dx.lerp(_a, alpha(this.dCutoff));
    this.x.lerp(v, alpha(this.minCutoff + this.beta * this.dx.length() * 10));
    return out.copy(this.x);
  }
}
