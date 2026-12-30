// Works out where the pilot's elbows are. Headsets track hands and head only, so the arm between them is solved from human proportions.
// Pure logic (no DOM, no renderer), unit-tested. Pilot space, metres.
import { Vector3, Quaternion } from 'three';

export const UPPER_ARM = 0.29, FOREARM = 0.262;
const SHOULDER = new Vector3(0.18, -0.2, 0.07); // from the eyes
const MAX_BEND = Math.cos(1.31); // a wrist bends about 75 degrees at most
const _d = new Vector3(), _p = new Vector3(), _back = new Vector3(), _little = new Vector3(), _axis = new Vector3(), _q = new Quaternion();

export class ArmSolver {
  constructor(side) { this.side = side; this.shoulder = new Vector3(); this.elbow = new Vector3(); this.dir = new Vector3(0, 0.3, -1).normalize(); this.pole = new Vector3(side * 0.4, -0.9, 0.2); this.ready = false; }
  reset() { this.ready = false; }

  /** head: eye position; wrist, quat: tracked wrist. Fills `elbow` and `dir`, the unit vector from elbow to wrist. */
  update(head, wrist, quat, dt) {
    const s = this.side; this.shoulder.set(SHOULDER.x * s, SHOULDER.y, SHOULDER.z).add(head);
    _d.subVectors(wrist, this.shoulder); const reach = _d.length() || 1e-6; _d.divideScalar(reach);
    const k = Math.max(1, reach / ((UPPER_ARM + FOREARM) * 0.985)), a = UPPER_ARM * k, b = FOREARM * k, d = Math.max(reach, Math.abs(a - b) + 0.03); // longer arms than average simply scale up
    // The elbow can sit anywhere on a circle around the shoulder-wrist line. It hangs down and out, behind the hand, and swings toward the little finger's side.
    _back.set(0, 0, 1).applyQuaternion(quat); _little.set(s, 0, 0).applyQuaternion(quat);
    _p.set(s * 0.35, -0.9, 0.12).addScaledVector(_back, 0.8).addScaledVector(_little, 0.3); _p.addScaledVector(_d, -_p.dot(_d));
    const sure = Math.min(1, _p.lengthSq()); if (sure < 1e-4) _p.copy(this.pole); _p.normalize(); // unsure when the line itself points where the elbow wants to go: then change slowly
    if (this.ready) this.pole.lerp(_p, 1 - Math.exp(-dt * 14 * sure)).normalize(); else { this.pole.copy(_p); this.ready = true; }
    const along = (a * a - b * b + d * d) / (2 * d), out = Math.sqrt(Math.max(0, a * a - along * along));
    _p.copy(this.pole).addScaledVector(_d, -this.pole.dot(_d)).normalize();
    this.elbow.copy(this.shoulder).addScaledVector(_d, along).addScaledVector(_p, out);
    this.dir.subVectors(wrist, this.elbow).normalize();
    // Never let the wrist fold further than a real one
    _back.negate(); const c = this.dir.dot(_back);
    if (c < MAX_BEND) { _axis.crossVectors(this.dir, _back); if (_axis.lengthSq() > 1e-6) this.dir.applyQuaternion(_q.setFromAxisAngle(_axis.normalize(), Math.acos(Math.max(-1, c)) - Math.acos(MAX_BEND))); }
    this.elbow.copy(wrist).addScaledVector(this.dir, -b);
    return this;
  }
}

/** Follows a moving target with a little mass and no lag at steady speed (critically damped, exact for any frame time). */
export class Follower {
  constructor(rate = 42) { this.rate = rate; this.pos = new Vector3(); this.vel = new Vector3(); this.goal = new Vector3(); this.ready = false; }
  set(p) { this.pos.copy(p); this.goal.copy(p); this.vel.set(0, 0, 0); this.ready = true; }
  /** Adds a knock, for recoil. */
  kick(v) { this.vel.add(v); }
  update(target, dt) {
    if (!this.ready) { this.set(target); return this.pos; }
    if (dt <= 0) return this.pos;
    const n = this.rate, f = Math.exp(-n * dt);
    for (const c of ['x', 'y', 'z']) {
      const vt = (target[c] - this.goal[c]) / dt, e = this.pos[c] - this.goal[c], de = this.vel[c] - vt, t = (de + n * e) * dt;
      this.pos[c] = target[c] + (e + t) * f; this.vel[c] = vt + (de - n * t) * f;
    }
    this.goal.copy(target); return this.pos;
  }
}
