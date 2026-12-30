// Turns raw headset hand data into steady, continuous hands. Pure logic (no DOM, no renderer), unit-tested.
// The headset's cameras see hands less often than the screen draws, lose them for a moment in fast punches, and now and then report a wrong spot. This:
//  - times each new camera sample, so speed is right even when the same pose is delivered twice, and moves the hand on between samples
//  - filters shake while the hand is slow and gets out of the way when it is fast
//  - carries a hand on through short dropouts, and eases it back when it returns instead of snapping
//  - ignores single wild samples
import { Vector3, Quaternion } from 'three';

export const TRACK = {
  coast: 0.16,        // seconds a lost hand keeps moving on its own
  predict: 0.022,     // longest step ahead between camera samples
  jump: 0.28,         // metres a hand may appear to leap in one sample before it is doubted
  doubts: 3,          // samples in a row before a leap is believed
  settle: 13,         // how fast a returning hand eases back to the real one
  posCut: 2.2, posBeta: 14, rotCut: 2.6, rotBeta: 1.4, jointCut: 4.5, jointBeta: 26,
};
const alpha = (cut, dt) => { const r = 2 * Math.PI * cut * dt; return r / (r + 1); };
const _v = new Vector3(), _w = new Vector3(), _q = new Quaternion(), _r = new Quaternion(), _inv = new Quaternion();

export class HandStabilizer {
  constructor(T = TRACK) {
    this.T = T; const list = (n, f) => Array.from({ length: n }, f);
    this.pos = new Vector3(); this.quat = new Quaternion(); this.vel = new Vector3(); this.turn = 0;      // filtered wrist
    this.lp = list(25, () => new Vector3()); this.lq = list(25, () => new Quaternion());                   // joints relative to the wrist
    this.rawPos = new Vector3(); this.rawTip = new Vector3(); this.rawQuat = new Quaternion();
    this.offPos = new Vector3(); this.offQuat = new Quaternion();                                          // what is left to ease out after a dropout
    this.outPos = new Vector3(); this.outQuat = new Quaternion();
    this.reset();
  }
  reset() { this.live = false; this.lost = 99; this.since = 0; this.doubt = 0; this.vel.set(0, 0, 0); this.offPos.set(0, 0, 0); this.offQuat.identity(); }

  /** raw: {pos[25], quat[25]} or null when the headset has no hand. Writes the steady hand into out and returns true while there is one to show. */
  update(raw, dt, out) {
    const T = this.T; this.since += dt;
    if (raw && this.live && this.lost === 0) { // is it a leap no hand could make?
      _v.copy(this.rawPos).addScaledVector(this.vel, this.since);
      if (raw.pos[0].distanceTo(_v) > T.jump + this.vel.length() * this.since && ++this.doubt < T.doubts) raw = null; else this.doubt = raw ? 0 : this.doubt;
      if (!raw) { this.move(dt); return this.write(out); }
    }
    if (!raw) {
      this.lost += dt; if (!this.live) return false;
      if (this.lost > T.coast) { this.live = false; this.vel.set(0, 0, 0); return false; }
      this.vel.multiplyScalar(Math.exp(-dt * 7)); this.move(dt); return this.write(out);
    }
    const p = raw.pos[0], q = raw.quat[0];
    if (!this.live) { // first sight, or back after a long gap
      const near = this.lost < 0.7; this.offPos.set(0, 0, 0); this.offQuat.identity(); if (near) this.ease(p, q);
      this.pos.copy(p); this.quat.copy(q); this.vel.set(0, 0, 0); this.turn = 0; this.take(raw, 1); this.mark(raw); this.live = true; this.lost = 0; this.doubt = 0; return this.write(out);
    }
    if (this.lost > 0) { this.ease(p, q); this.pos.copy(p); this.quat.copy(q); this.take(raw, 1); this.vel.multiplyScalar(0.6); this.mark(raw); this.lost = 0; this.settle(dt); return this.write(out); }
    if (p.distanceToSquared(this.rawPos) < 1e-12 && raw.pos[9].distanceToSquared(this.rawTip) < 1e-12) { if (this.since <= T.predict) this.move(dt); else this.settle(dt); return this.write(out); } // the same camera sample again
    const h = Math.max(this.since, 1e-3); // time between real samples
    _v.subVectors(p, this.rawPos).divideScalar(h); this.vel.lerp(_v, alpha(9, h));
    this.pos.lerp(p, alpha(T.posCut + T.posBeta * this.vel.length(), h));
    const w = 2 * Math.acos(Math.min(1, Math.abs(this.rawQuat.dot(q)))) / h; this.turn += (w - this.turn) * alpha(6, h);
    this.quat.slerp(q, alpha(T.rotCut + T.rotBeta * this.turn, h));
    this.take(raw, h); this.mark(raw); this.settle(dt); return this.write(out);
  }

  /** Remembers how far the shown hand is from the real one, to be eased out. */
  ease(p, q) { this.offPos.subVectors(this.outPos, p); this.offQuat.copy(this.outQuat).multiply(_inv.copy(q).invert()); }
  settle(dt) { const k = 1 - Math.exp(-dt * this.T.settle); this.offPos.multiplyScalar(1 - k); this.offQuat.slerp(_r.identity(), k); }
  move(dt) { this.pos.addScaledVector(this.vel, dt); this.settle(dt); }
  mark(raw) { this.rawPos.copy(raw.pos[0]); this.rawTip.copy(raw.pos[9]); this.rawQuat.copy(raw.quat[0]); this.since = 0; }
  take(raw, h) {
    const T = this.T; _inv.copy(raw.quat[0]).invert();
    for (let j = 1; j < 25; j++) {
      _w.subVectors(raw.pos[j], raw.pos[0]).applyQuaternion(_inv); _q.copy(_inv).multiply(raw.quat[j]);
      if (h >= 1) { this.lp[j].copy(_w); this.lq[j].copy(_q); continue; }
      const k = alpha(T.jointCut + T.jointBeta * (_w.distanceTo(this.lp[j]) / h), h); this.lp[j].lerp(_w, k); this.lq[j].slerp(_q, k);
    }
  }
  write(out) {
    const P = this.outPos.copy(this.pos).add(this.offPos), Q = this.outQuat.copy(this.offQuat).multiply(this.quat);
    out.pos[0].copy(P); out.quat[0].copy(Q);
    for (let j = 1; j < 25; j++) { out.pos[j].copy(this.lp[j]).applyQuaternion(Q).add(P); out.quat[j].copy(Q).multiply(this.lq[j]); }
    return true;
  }
}

/** Fills joints the headset could not place from the last full hand, so one hidden fingertip does not drop the whole hand. ok: which joints are fresh. */
export function patchHand(raw, ok, memory) {
  let missing = 0; for (let j = 0; j < 25; j++) if (!ok[j]) missing++;
  if (!ok[0]) return false;
  if (missing) {
    if (!memory.ready || missing > 14) return false;
    for (let j = 1; j < 25; j++) if (!ok[j]) { raw.pos[j].copy(memory.pos[j]).applyQuaternion(raw.quat[0]).add(raw.pos[0]); raw.quat[j].copy(raw.quat[0]).multiply(memory.quat[j]); }
  }
  _inv.copy(raw.quat[0]).invert(); memory.ready = true;
  for (let j = 1; j < 25; j++) if (ok[j]) { memory.pos[j].subVectors(raw.pos[j], raw.pos[0]).applyQuaternion(_inv); memory.quat[j].copy(_inv).multiply(raw.quat[j]); }
  return true;
}
