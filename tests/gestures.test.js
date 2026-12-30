import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, Quaternion, Euler } from 'three';
import { poseHand, POSES, lerpPose, J } from '../src/xr/syntheticHand.js';
import { createHandState, analyzeHand, isGuard, isOverdrivePose, HandEvents, OneEuroVec3, palmNormal } from '../src/xr/gestures.js';

const HEAD = new Vector3(0, 0, 0);
const DT = 1 / 72;
const q = (x, y, z) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));
const PALM_FWD = q(Math.PI / 2, 0, 0); // fingers up, palm away from the pilot

function make(side, pose, pos, quat = new Quaternion(), frames = 1, vel = new Vector3()) {
  const h = createHandState(side);
  h.tracked = true;
  const p = pos.clone();
  for (let i = 0; i < frames; i++) {
    poseHand(h, side, p, quat, pose);
    analyzeHand(h, DT);
    p.addScaledVector(vel, DT);
  }
  return h;
}

for (const side of ['left', 'right']) {
  test(`${side}: fist and open are told apart`, () => {
    const fist = make(side, POSES.fist, new Vector3(0, 0, -0.3));
    assert.ok(fist.fist && !fist.open && fist.curl > 0.9, `curl ${fist.curl}`);
    const open = make(side, POSES.open, new Vector3(0, 0, -0.3));
    assert.ok(open.open && !open.fist && open.curl < 0.1, `curl ${open.curl}`);
    const relaxed = make(side, POSES.relaxed, new Vector3(0, 0, -0.3));
    assert.ok(!relaxed.fist, 'a relaxed hand must not count as a fist');
  });

  test(`${side}: palm normal points out of the palm`, () => {
    const h = make(side, POSES.open, new Vector3(), new Quaternion()); // palm down
    assert.ok(palmNormal(h.pos, side, new Vector3()).y < -0.95);
    const f = make(side, POSES.open, new Vector3(0, 0, -0.4), PALM_FWD);
    assert.ok(f.normal.z < -0.95 && f.fingers.y > 0.95 && f.palmForward);
  });

  test(`${side}: thumb is on the inner side with palms down`, () => {
    const h = make(side, POSES.open, new Vector3());
    assert.ok(Math.sign(h.pos[J.THUMB[3]].x) === (side === 'left' ? 1 : -1));
  });

  test(`${side}: pointing is detected for button pokes`, () => {
    const h = make(side, POSES.point, new Vector3(0, 0, -0.3));
    assert.ok(h.pointing && !h.open && !h.fist);
  });
}

test('fist detection has hysteresis and does not flicker', () => {
  const h = createHandState('right');
  h.tracked = true;
  let flips = 0, last = false;
  for (let i = 0; i < 200; i++) {
    const t = 0.55 + Math.sin(i) * 0.03;
    poseHand(h, 'right', new Vector3(0, 0, -0.3), new Quaternion(), lerpPose(POSES.open, POSES.fist, t));
    analyzeHand(h, DT);
    if (h.fist !== last) flips++;
    last = h.fist;
  }
  assert.ok(flips <= 1, `flipped ${flips} times`);
});

test('fast forward fist is a punch; slow or open-handed is not', () => {
  const run = (pose, speed) => {
    const h = make('right', pose, new Vector3(0.15, -0.2, -0.25), new Quaternion(), 12, new Vector3(0, 0, -speed));
    return new HandEvents().update(h, HEAD, DT);
  };
  assert.ok(run(POSES.fist, 2.5).punching);
  assert.ok(!run(POSES.fist, 0.4).punching);
  assert.ok(!run(POSES.open, 2.5).punching);
});

test('pulling the fist back is not a punch', () => {
  const h = make('right', POSES.fist, new Vector3(0.15, -0.2, -0.6), new Quaternion(), 12, new Vector3(0, 0, 2.5));
  assert.ok(!new HandEvents().update(h, HEAD, DT).punching);
});

test('guard needs both fists by the face', () => {
  const up = q(Math.PI / 2, 0, 0);
  const L = make('left', POSES.fist, new Vector3(-0.13, -0.2, -0.25), up, 3);
  const R = make('right', POSES.fist, new Vector3(0.13, -0.2, -0.25), up, 3);
  assert.ok(isGuard(L, R, HEAD));
  const low = make('right', POSES.fist, new Vector3(0.13, -0.55, -0.25), up, 3);
  assert.ok(!isGuard(L, low, HEAD));
  const out = make('right', POSES.fist, new Vector3(0.13, -0.15, -0.65), up, 3);
  assert.ok(!isGuard(L, out, HEAD));
  const openR = make('right', POSES.open, new Vector3(0.13, -0.2, -0.25), up, 3);
  assert.ok(!isGuard(L, openR, HEAD));
});

test('palm blast: needs a charge, then a push, and fires once', () => {
  const h = createHandState('right'); h.tracked = true;
  const ev = new HandEvents(), p = new Vector3(0.15, -0.2, -0.25);
  let shots = 0;
  const step = (vz, n) => { for (let i = 0; i < n; i++) { p.z += vz * DT; poseHand(h, 'right', p, PALM_FWD, POSES.open); analyzeHand(h, DT); if (ev.update(h, HEAD, DT).blast) shots++; } };
  step(-1.5, 8);
  assert.equal(shots, 0, 'no shot without charge');
  step(0, 60);
  assert.equal(h.charge, 1);
  step(-1.5, 12);
  assert.equal(shots, 1);
});

test('overdrive needs both palms out together', () => {
  const L = make('left', POSES.open, new Vector3(-0.1, -0.2, -0.45), PALM_FWD);
  const R = make('right', POSES.open, new Vector3(0.1, -0.2, -0.45), PALM_FWD);
  assert.ok(isOverdrivePose(L, R, HEAD));
  const far = make('right', POSES.open, new Vector3(0.5, -0.2, -0.45), PALM_FWD);
  assert.ok(!isOverdrivePose(L, far, HEAD));
});

test('losing tracking clears actions and does not create a velocity spike', () => {
  const h = make('right', POSES.fist, new Vector3(0, 0, -0.3), new Quaternion(), 5);
  h.tracked = false; analyzeHand(h, DT);
  assert.ok(!h.palmForward && h.lostFor > 0);
  h.tracked = true;
  poseHand(h, 'right', new Vector3(0.4, 0, -0.6), new Quaternion(), POSES.fist);
  analyzeHand(h, DT);
  assert.ok(h.speed < 0.1, `speed ${h.speed}`);
});

test('One Euro filter removes jitter but follows fast motion', () => {
  const f = new OneEuroVec3(), out = new Vector3();
  let max = 0;
  for (let i = 0; i < 200; i++) { f.filter(new Vector3(i % 2 ? 0.002 : -0.002, 0, 0), DT, out); if (i > 50) max = Math.max(max, Math.abs(out.x)); }
  assert.ok(max < 0.0012, `jitter ${max}`);
  const p = new Vector3();
  for (let i = 0; i < 20; i++) { p.x += 3 * DT; f.filter(p, DT, out); }
  assert.ok(p.x - out.x < 0.05, `lag ${p.x - out.x}`);
});
