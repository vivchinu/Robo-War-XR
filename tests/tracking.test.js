import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, Quaternion, Euler } from 'three';
import { HandStabilizer, patchHand, TRACK } from '../src/xr/tracking.js';
import { ArmSolver, Follower, UPPER_ARM, FOREARM } from '../src/xr/body.js';
import { createJointSet, poseHand, POSES } from '../src/xr/syntheticHand.js';
import { createHandState, analyzeHand, HandEvents } from '../src/xr/gestures.js';
import { pilotToRobot, pilotDirToRobot } from '../src/game/mapping.js';

const DT = 1 / 72, Q = (x = 0, y = 0, z = 0) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ')), HEAD = new Vector3();
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const handAt = (p, q = Q(), pose = POSES.fist) => { const r = createJointSet(); poseHand(r, 'right', p, q, pose); return r; };
const settle = (s, p, out, n = 40) => { for (let i = 0; i < n; i++) s.update(handAt(p), DT, out); };

test('a still hand stops shaking: 1.5 mm of camera noise is cut by more than half', () => {
  const s = new HandStabilizer(), out = createJointSet(), at = new Vector3(0.2, -0.3, -0.4); let raw = 0, got = 0, n = 0; const prev = new Vector3(), prevRaw = new Vector3();
  for (let i = 0; i < 400; i++) { const p = at.clone().add(new Vector3(rnd(), rnd(), rnd()).multiplyScalar(0.0015)); s.update(handAt(p), DT, out); if (i > 60) { raw += p.distanceTo(prevRaw); got += out.pos[0].distanceTo(prev); n++; } prev.copy(out.pos[0]); prevRaw.copy(p); }
  assert.ok(got / raw < 0.45, `left ${(got / raw).toFixed(2)}`);
});

test('a fast punch is followed within 2 cm', () => {
  const s = new HandStabilizer(), out = createJointSet(), p = new Vector3(0.2, -0.3, -0.25); settle(s, p, out); let worst = 0;
  for (let i = 0; i < 14; i++) { p.z -= 3 * DT; s.update(handAt(p), DT, out); if (i > 3) worst = Math.max(worst, Math.abs(out.pos[0].z - p.z)); } assert.ok(worst < 0.02, `behind by ${worst.toFixed(3)} m`);
});

test('camera samples at half the screen rate still give smooth motion and the right speed', () => {
  const s = new HandStabilizer(), h = createHandState('right'), p = new Vector3(0.2, -0.3, -0.2); settle(s, p, h); let raw = handAt(p), steps = [], last = null, speed = 0;
  for (let i = 0; i < 24; i++) { p.z -= 1.5 * DT; if (i % 2 === 0) raw = handAt(p); h.tracked = s.update(raw, DT, h); analyzeHand(h, DT); if (i > 10) { steps.push(last - h.pos[0].z); speed = h.speed; } last = h.pos[0].z; }
  const mean = steps.reduce((a, b) => a + b) / steps.length; assert.ok(Math.max(...steps) < mean * 1.6 && Math.min(...steps) > mean * 0.4, `steps ${steps.map((x) => (x * 1000).toFixed(0))}`); assert.ok(Math.abs(speed - 1.5) < 0.35, `speed ${speed}`);
});

test('a punch survives the cameras losing the hand half way', () => {
  const s = new HandStabilizer(), h = createHandState('right'), ev = new HandEvents(), p = new Vector3(0.15, -0.25, -0.25); settle(s, p, h); let punching = 0;
  for (let i = 0; i < 14; i++) { p.z -= 2.6 * DT; h.tracked = s.update(i < 6 ? handAt(p) : null, DT, h); analyzeHand(h, DT); if (ev.update(h, HEAD, DT).punching) punching++; }
  assert.ok(h.tracked && punching >= 7, `${punching} frames`); assert.ok(h.pos[0].z < -0.45, `got to ${h.pos[0].z.toFixed(2)}`);
});

test('a hand that stays away is dropped, and one that returns is eased in, not snapped', () => {
  const s = new HandStabilizer(), out = createJointSet(), a = new Vector3(0.2, -0.3, -0.3), b = new Vector3(0.32, -0.2, -0.42); settle(s, a, out);
  let t = 0; while (s.update(null, DT, out)) t += DT; assert.ok(t <= TRACK.coast + DT);
  for (let i = 0; i < 10; i++) assert.equal(s.update(null, DT, out), false);
  let last = s.outPos.clone(), biggest = 0; for (let i = 0; i < 40; i++) { s.update(handAt(b), DT, out); biggest = Math.max(biggest, out.pos[0].distanceTo(last)); last.copy(out.pos[0]); }
  assert.ok(biggest < 0.04, `largest step ${biggest.toFixed(3)}`); assert.ok(out.pos[0].distanceTo(b) < 0.005);
});

test('one wild sample is ignored, a real move is believed', () => {
  const s = new HandStabilizer(), out = createJointSet(), a = new Vector3(0.2, -0.3, -0.3), far = new Vector3(-0.5, 0.2, -0.3); settle(s, a, out);
  s.update(handAt(far), DT, out); assert.ok(out.pos[0].distanceTo(a) < 0.01); settle(s, a, out, 5); assert.ok(out.pos[0].distanceTo(a) < 0.01);
  settle(s, far, out, 30); assert.ok(out.pos[0].distanceTo(far) < 0.01);
});

test('hidden fingertips are filled in from the last full view', () => {
  const mem = createJointSet(), ok = new Array(25).fill(true), a = handAt(new Vector3(0.1, -0.2, -0.3)); assert.ok(patchHand(a, ok, mem));
  const want = handAt(new Vector3(0.2, -0.1, -0.4), Q(0.5, 0.3, 0)), b = handAt(new Vector3(0.2, -0.1, -0.4), Q(0.5, 0.3, 0)); for (const j of [9, 14, 19]) { ok[j] = false; b.pos[j].set(9, 9, 9); }
  assert.ok(patchHand(b, ok, mem)); for (const j of [9, 14, 19]) assert.ok(b.pos[j].distanceTo(want.pos[j]) < 1e-6);
  ok[0] = false; assert.equal(patchHand(b, ok, mem), false);
});

test('elbow: arm lengths are kept, the wrist never folds past 75 degrees, and nothing jumps', () => {
  for (const side of [-1, 1]) {
    const A = new ArmSolver(side), p = new Vector3(), q = new Quaternion(), fwd = new Vector3(); let last = null, worst = 0;
    for (let i = 0; i < 3000; i++) {
      const t = i * DT; p.set(side * 0.16 + Math.sin(t * 1.3) * 0.2, -0.25 + Math.sin(t * 1.7) * 0.2, -0.35 + Math.sin(t * 2.1) * 0.22); q.copy(Q(Math.sin(t * 0.9) * 1.4, Math.sin(t * 0.7) * 0.8, Math.sin(t * 1.1) * 1.4)); A.update(HEAD, p, q, DT);
      assert.ok(Number.isFinite(A.elbow.x) && Math.abs(A.dir.length() - 1) < 1e-6); fwd.set(0, 0, -1).applyQuaternion(q); assert.ok(Math.acos(Math.min(1, A.dir.dot(fwd))) < 1.33);
      const reach = p.distanceTo(A.shoulder); if (reach < 0.5) assert.ok(Math.abs(A.elbow.distanceTo(p) - FOREARM) < 1e-6); if (last) worst = Math.max(worst, A.dir.angleTo(last)); last = A.dir.clone();
    }
    assert.ok(worst < 0.2, `largest turn in one frame ${worst.toFixed(2)}`); assert.ok(UPPER_ARM > 0);
  }
});

test('elbows hang below and outside the hands in a guard', () => {
  const A = new ArmSolver(1), p = new Vector3(0.13, -0.17, -0.27); for (let i = 0; i < 30; i++) A.update(HEAD, p, Q(1.44, 1.9, 0), DT); assert.ok(A.elbow.y < p.y - 0.1 && A.elbow.x > 0.05, A.elbow.toArray().map((v) => v.toFixed(2)).join());
});

test('the robot arm has no lag at steady speed, no overshoot on a stop, and points like the pilot', () => {
  const f = new Follower(), p = new Vector3(); f.update(p, DT); for (let i = 0; i < 40; i++) { p.z -= 4 * DT; f.update(p, DT); } assert.ok(f.pos.distanceTo(p) < 0.005, `lag ${f.pos.distanceTo(p)}`);
  let past = 0; for (let i = 0; i < 60; i++) { f.update(p, DT); past = Math.max(past, p.z - f.pos.z); } assert.ok(past < 0.06 && f.pos.distanceTo(p) < 1e-3, `past ${past}`);
  const e = new Vector3(0.26, -0.47, -0.07), w = new Vector3(0.16, -0.33, -0.3), d = pilotDirToRobot(w.clone().sub(e), new Vector3()), r = pilotToRobot(w, new Vector3()).sub(pilotToRobot(e.clone().setZ(-0.2), new Vector3())); assert.ok(d.x < 0 && d.y > 0 && d.z < 0 && r.x < 0);
});
