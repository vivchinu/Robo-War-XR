import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, Quaternion } from 'three';
import { Controls, gripPoint } from '../src/game/controls.js';
import { ORIENT } from '../src/xr/input.js';
import { POSES, poseHand } from '../src/xr/syntheticHand.js';
import { createHandState, analyzeHand, isGuard } from '../src/xr/gestures.js';
import { POWER, VENT } from '../src/game/combat.js';

const DT = 1 / 72, spec = {
  power: { pivot: [-0.628, -0.462, -0.3], grip: [-0.628, -0.32, -0.3] }, vent: { pivot: [0.497, -0.462, -0.3], grip: [0.497, -0.32, -0.3] }, horn: { grip: [0.3, 0.262, -0.245] }, globe: [0.592, -0.405, -0.468],
  switches: ['LIGHTS', 'WIPERS', 'CABIN', 'MUSIC'].map((name, i) => ({ name, bone: 3 + i, tag: 4 + i, pivot: [0.645, -0.4145, -0.352 + i * 0.048] })),
};
/** A pilot whose hands are moved by where they grip. */
function bench() {
  const log = [], C = new Controls(spec, (id, v) => log.push([id, v?.isVector3 ? 'moved' : v]), { screens: [new Vector3(-0.475, 0.155, -0.545), new Vector3(0.475, 0.155, -0.545)] });
  const hands = [createHandState('left'), createHandState('right')], P = new Vector3(), at = [new Vector3(-0.19, -0.3, -0.31), new Vector3(0.19, -0.3, -0.31)], pose = [POSES.open, POSES.open];
  const probe = [createHandState('left'), createHandState('right')]; // a second pair finds the wrist that puts the grip where it should be
  const put = (i) => { const h = hands[i], t = probe[i], q = ORIENT.fistForward(i ? 1 : -1, new Quaternion()); poseHand(t, h.handedness, at[i], q, pose[i]); t.tracked = true; analyzeHand(t, 0); gripPoint(t, P); poseHand(h, h.handedness, at[i].clone().multiplyScalar(2).sub(P), q, pose[i]); };
  const frame = (seen = true, tips) => { hands.forEach((h, i) => { put(i); h.tracked = seen; analyzeHand(h, DT); }); C.update(hands, DT, { tips }); };
  return { C, log, hands, at, pose, frame, move: (i, to, secs) => { const from = at[i].clone(), n = Math.ceil(secs / DT); for (let k = 1; k <= n; k++) { at[i].lerpVectors(from, to, k / n); frame(); } }, wait: (n, seen) => { for (let k = 0; k < n; k++) frame(seen); }, count: (id) => log.filter((l) => l[0] === id).length };
}
const grip = (c) => c.grip(new Vector3());

test('close a hand on the vent lever, pull it, let go: it fires once and springs back', () => {
  const b = bench(), v = b.C.vent; b.wait(5); b.move(1, grip(v), 0.4); assert.equal(b.C.hand[1].over, v); b.pose[1] = POSES.fist; b.wait(4); assert.equal(b.C.hand[1].held, v); assert.ok(b.C.busy(1) && !b.C.busy(0));
  b.move(1, new Vector3(0.497, -0.33, -0.2), 0.4); b.wait(10); assert.equal(b.count('vent'), 1, `angle ${v.angle.toFixed(2)}`); b.pose[1] = POSES.open; b.wait(60); assert.ok(!b.C.busy(1) && Math.abs(v.angle - v.home) < 0.03); assert.equal(b.count('vent'), 1);
});

test('the glove closes on the handle, wherever near it the hand closed', () => {
  const b = bench(), p = grip(b.C.vent).add(new Vector3(0.02, 0.03, 0.025)); b.wait(5); b.move(1, p, 0.4); b.pose[1] = POSES.fist; b.wait(40); const s = b.C.hand[1]; assert.ok(s.held); assert.ok(b.C.vent.distance(s.point.clone().add(s.snap)) < 0.004);
});

test('the power lever clicks into three stops and stays there', () => {
  const b = bench(), l = b.C.power; b.wait(5); b.move(0, grip(l), 0.4); b.pose[0] = POSES.fist; b.wait(5);
  b.move(0, new Vector3(-0.628, -0.33, -0.385), 0.4); b.wait(8); assert.equal(l.stop, 0); b.move(0, new Vector3(-0.628, -0.33, -0.215), 0.6); b.wait(8); assert.equal(l.stop, 2); b.pose[0] = POSES.open; b.move(0, new Vector3(-0.2, -0.3, -0.3), 0.4); assert.equal(l.stop, 2); assert.ok(Math.abs(l.angle - 0.48) < 0.02);
  assert.deepEqual(b.log.filter((x) => x[0] === 'power').map((x) => x[1]), [0, 1, 2]);
});

test('fists passing by, punches and guards never take hold of anything', () => {
  const b = bench(); b.wait(5); b.pose[0] = b.pose[1] = POSES.fist; b.wait(20);
  for (const c of [b.C.vent, b.C.horn, b.C.screens[1]]) { b.move(1, grip(c), 0.35); b.wait(10); b.move(1, new Vector3(0.19, -0.3, -0.31), 0.35); }
  b.pose[1] = POSES.open; b.wait(20); const to = grip(b.C.screens[1]); b.move(1, to.clone().add(new Vector3(-0.1, -0.05, 0.12)), 0.05); b.pose[1] = POSES.fist; b.move(1, to.clone().add(new Vector3(0.05, 0.03, -0.1)), 0.07); // closes while flying past
  assert.equal(b.log.length, 0, JSON.stringify(b.log));
  const g = bench(); g.at[0].set(-0.13, -0.16, -0.28); g.at[1].set(0.13, -0.16, -0.28); g.wait(5); g.pose[0] = g.pose[1] = POSES.fist; g.wait(20); assert.ok(isGuard(g.hands[0], g.hands[1], new Vector3())); assert.equal(g.log.length, 0);
});

test('horn: pull down to sound it, once per pull', () => {
  const b = bench(), h = b.C.horn; b.wait(5); b.move(1, grip(h), 0.5); b.pose[1] = POSES.fist; b.wait(4); assert.equal(b.C.hand[1].held, h); b.move(1, grip(h).add(new Vector3(0, -0.07, 0)), 0.3); b.wait(20); assert.equal(b.count('horn'), 1); b.pose[1] = POSES.open; b.wait(60); assert.ok(h.pos.distanceTo(h.home) < 0.002);
});

test('a screen goes where it is carried but never into the middle of the view', () => {
  const b = bench(), s = b.C.screens[1]; b.wait(5); b.move(1, grip(s).add(new Vector3(0.05, -0.06, 0.02)), 0.5); b.pose[1] = POSES.fist; b.wait(4); assert.equal(b.C.hand[1].held, s); b.move(1, new Vector3(0.58, 0.02, -0.42), 0.6); assert.ok(s.pos.x > 0.5 && s.pos.y < 0.14); b.move(1, new Vector3(0.48, 0.1, -0.5), 0.3); b.move(1, new Vector3(0.4, 0.1, -0.5), 0.3); assert.ok(s.pos.x >= 0.36);
  b.pose[1] = POSES.open; b.wait(20); assert.deepEqual(b.log.at(-1), ['screenR', 'moved']);
});

test('a hold survives a short loss of tracking, and ends if the hand stays away', () => {
  const b = bench(); b.wait(5); b.move(1, grip(b.C.vent), 0.4); b.pose[1] = POSES.fist; b.wait(4); b.wait(12, false); assert.ok(b.C.busy(1)); b.wait(20, false); assert.ok(!b.C.busy(1));
});

test('switches: a fingertip flips the one it presses, and must lift before the next press', () => {
  const b = bench(), S = b.C.switches, z = S.list[1].pivot.z, tip = (y) => [null, new Vector3(0.648, -0.4145 + y, z + 0.008)]; for (let k = 0; k <= 20; k++) b.frame(true, tip(0.05 - k * 0.0025)); for (let k = 0; k < 60; k++) b.frame(true, tip(0)); assert.deepEqual(b.log, [['WIPERS', false]]); assert.ok(S.list[1].angle > 0.15);
  for (let k = 0; k < 20; k++) b.frame(true, tip(0.03)); for (let k = 0; k < 5; k++) b.frame(true, tip(0)); assert.deepEqual(b.log.at(-1), ['WIPERS', true]);
});

test('an open hand sweeping past the hologram spins it, and it comes to rest facing ahead', () => {
  const b = bench(), g = b.C.globe; b.wait(5); b.move(1, g.at.clone().add(new Vector3(-0.09, 0.02, 0.09)), 0.5); b.move(1, g.at.clone().add(new Vector3(0.09, 0.02, 0.09)), 0.2); assert.ok(g.rate > 1, `rate ${g.rate}`); b.move(1, new Vector3(0.19, -0.3, -0.31), 0.4); b.wait(72 * 12); assert.ok(Math.abs(Math.sin(g.yaw / 2)) < 0.05, `yaw ${g.yaw}`);
});

test('mouse: hovering finds a control, a click works it', () => {
  const b = bench(), eye = new Vector3(), look = (p) => ({ from: eye, dir: p.clone().normalize(), down: false }), run = (ray, n) => { for (let k = 0; k < n; k++) { b.hands.forEach((h) => { h.tracked = true; }); b.C.update(b.hands, DT, { ray }); } }; b.wait(2);
  let ray = look(grip(b.C.vent)); run(ray, 2); assert.equal(b.C.hot, b.C.vent); assert.ok(b.C.operate(b.C.hot, eye)); run(ray, 90); assert.equal(b.count('vent'), 1); assert.ok(!b.C.busy(1));
  ray = look(b.C.switches.list[2].pivot); run(ray, 2); assert.equal(b.C.hot, 2); b.C.operate(b.C.hot, eye); run(ray, 90); assert.deepEqual(b.log.at(-1), ['CABIN', false]);
  for (const want of [2, 0, 1]) { b.C.operate('power'); run(look(new Vector3(0, 0, -1)), 90); assert.equal(b.C.power.stop, want); } run(look(new Vector3(0, 0, -1)), 2); assert.equal(b.C.hot, null);
});

test('power settings are fair trades', () => { const [a, e, s] = POWER; assert.ok(a.deal > 1 && a.take > 1 && s.deal < 1 && s.take < 1 && e.deal === 1 && e.take === 1 && a.charge < e.charge && e.charge < s.charge); assert.ok(VENT.energy > 0 && VENT.wait > 5); });
