import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { pilotToRobot, robotToPilot, FIST_RADIUS, HAND_SCALE, EYE_HEIGHT } from '../src/game/mapping.js';

const fistDepth = (z) => { const r = pilotToRobot(new Vector3(0.05, -0.16, z), new Vector3()); r.z -= 0.09 * HAND_SCALE * 0.95; r.y += EYE_HEIGHT; return r; };
const CHEST = new Vector3(0, 4, -4.32), CHEST_RADIUS = 0.98; // enemy at melee distance

test('a short arm (wrist 0.43 m ahead of the eyes) can land a punch', () => assert.ok(fistDepth(-0.43).distanceTo(CHEST) < CHEST_RADIUS + FIST_RADIUS));
test('hands at rest do not touch the enemy', () => assert.ok(fistDepth(-0.3).distanceTo(CHEST) > CHEST_RADIUS + FIST_RADIUS + 0.3));
const SIEGE_HEAD = new Vector3(0, 3.76, -3.96), SIEGE_HEAD_RADIUS = 0.62; // MARK 5 carries its head low and in front of the hull
test('a short arm can also reach MARK 5', () => assert.ok(fistDepth(-0.43).distanceTo(SIEGE_HEAD) < SIEGE_HEAD_RADIUS + FIST_RADIUS));
test('hands at rest do not touch MARK 5', () => assert.ok(fistDepth(-0.3).distanceTo(SIEGE_HEAD) > SIEGE_HEAD_RADIUS + FIST_RADIUS + 0.3));
test('robotToPilot undoes pilotToRobot', () => { const p = new Vector3(0.2, -0.1, -0.5); assert.ok(robotToPilot(pilotToRobot(p, new Vector3()), new Vector3()).distanceTo(p) < 1e-9); });
