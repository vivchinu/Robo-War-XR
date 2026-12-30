// The hand-tracking guide: ghost hands show each move in place, and a step only completes when the tracker sees you do it.
import * as THREE from 'three/webgpu';
import { ORIENT } from '../xr/input.js';
import { POSES, lerpPose } from '../xr/syntheticHand.js';
import { MELEE } from './enemy.js';

const P = (h, x, y, z, q, pose) => { h.pos.set(x, y, z); h.quat.copy(q); h.pose = pose; h.on = true; };
const Q = { L: {}, R: {} };
for (const [k, f] of Object.entries(ORIENT)) { Q.L[k] = f(-1); Q.R[k] = f(1); }
const smooth = (t) => t * t * (3 - 2 * t), tri = (t) => { t %= 1; return t < 0.5 ? smooth(t * 2) : smooth(2 - t * 2); };
const mixA = { curl: [0, 0, 0, 0, 0], spread: 0 }, mixB = { curl: [0, 0, 0, 0, 0], spread: 0 };

/**
 * demo(t, L, R): animates the ghost hands. check(g, dt, s): returns progress 0..1.
 * s is scratch state, reset on entry. g is the Game.
 */
export const STEPS = [
  {
    id: 'calibrate', title: 'LINK UP', key: 'Hold R',
    text: 'Sit or stand comfortably. Hold both open palms up in front of you, matching the blue hands.',
    demo: (t, L, R) => { const b = Math.sin(t * 2) * 0.006; P(L, -0.15, -0.2 + b, -0.4, Q.L.palmForward, POSES.open); P(R, 0.15, -0.2 + b, -0.4, Q.R.palmForward, POSES.open); },
    check: (g, dt, s) => { const ok = g.input.hands.every((h) => h.tracked && h.palmForward); s.p = Math.max(0, (s.p || 0) + (ok ? dt / 1.1 : -dt)); return s.p; },
    done: (g) => g.recenter(),
  },
  {
    id: 'mirror', title: 'THE ROBOT IS YOU', key: 'Move the mouse, press Space',
    text: 'Move both hands and wiggle your fingers. The giant hands copy every joint.',
    demo: (t, L, R) => { const a = Math.sin(t * 1.8), k = tri(t * 0.5); P(L, -0.17 - a * 0.05, -0.22 + Math.cos(t * 1.8) * 0.05, -0.4, Q.L.palmForward, lerpPose(POSES.open, POSES.fist, k, mixA)); P(R, 0.17 - a * 0.05, -0.22 - Math.cos(t * 1.8) * 0.05, -0.4, Q.R.palmForward, lerpPose(POSES.open, POSES.fist, 1 - k, mixB)); },
    check: (g, dt, s) => { s.m ||= [0, 0]; g.input.hands.forEach((h, i) => { if (h.tracked) s.m[i] += Math.min(h.speed, 1.2) * dt; }); return (Math.min(1, s.m[0] / 0.75) + Math.min(1, s.m[1] / 0.75)) / 2; },
  },
  {
    id: 'cockpit', title: 'WORK THE COCKPIT', key: 'Press V, or click the red lever',
    text: 'Reach to the red lever on your right. Close your hand on it, pull it back, then let go. It fills your energy.',
    demo: (t, L, R) => { L.on = false; const k = (t * 0.42) % 1, near = smooth(Math.min(1, k / 0.25)), shut = smooth(Math.min(1, Math.max(0, (k - 0.25) / 0.1))), pull = smooth(Math.min(1, Math.max(0, (k - 0.4) / 0.25))), open = k > 0.85 ? 1 : 0; P(R, 0.4 + 0.09 * near, -0.24 - 0.07 * near, -0.24 - 0.03 * near + 0.12 * pull, Q.R.fistForward, lerpPose(POSES.open, POSES.fist, open ? 0 : shut, mixA)); },
    enter: (g) => { g.ventWait = 0; }, check: (g) => g.stats.vents,
  },
  {
    id: 'punch', title: 'PUNCH', key: 'Left / right click',
    text: 'Make a fist and punch straight at the robot. Fast punches hurt more. Aim high for head shots.',
    demo: (t, L, R) => { const k = (t * 0.8) % 1, hit = k < 0.3 ? smooth(k / 0.3) : k < 0.42 ? 1 : 1 - smooth((k - 0.42) / 0.58), right = Math.floor(t * 0.8) % 2; P(L, -0.14, -0.22, -0.28 - (right ? 0 : hit * 0.25), Q.L.fistForward, POSES.fist); P(R, 0.14, -0.22, -0.28 - (right ? hit * 0.25 : 0), Q.R.fistForward, POSES.fist); },
    check: (g) => g.stats.hits / 4, enemy: 'dummy', count: (g) => `${Math.min(4, g.stats.hits)} / 4 hits`,
  },
  {
    id: 'guard', title: 'GUARD', key: 'Hold Space',
    text: 'Raise both fists beside your face to put up the shield. Raise it just before impact to PARRY and stun.',
    demo: (t, L, R) => { const k = smooth(Math.min(1, (t % 2.4) / 0.45)); P(L, -0.13, -0.38 + 0.2 * k, -0.28, Q.L.guard, POSES.fist); P(R, 0.13, -0.38 + 0.2 * k, -0.28, Q.R.guard, POSES.fist); },
    check: (g) => (g.stats.blocks + g.stats.parries) / 2, enemy: 'jab', count: (g) => `${Math.min(2, g.stats.blocks + g.stats.parries)} / 2 blocked`,
  },
  {
    id: 'dodge', title: 'LEAN AND DUCK', key: 'A, D and S',
    text: 'Move your head to dodge. Lean left, lean right, then duck. Leaning beats straight punches and slams; ducking beats hooks.',
    demo: (t, L, R) => { L.on = R.on = false; },
    check: (g, dt, s) => { const l = g.input.lean, T = g.tuning; s.l ||= l.x < -T.leanX; s.r ||= l.x > T.leanX; s.d ||= l.y < T.duckY; g.guideMarks = [s.l, s.r, s.d]; return ((s.l ? 1 : 0) + (s.r ? 1 : 0) + (s.d ? 1 : 0)) / 3; },
    enemy: 'dummy', count: (g) => ['LEFT', 'RIGHT', 'DUCK'].map((n, i) => (g.guideMarks?.[i] ? '✓ ' : '· ') + n).join('    '),
  },
  {
    id: 'throw', title: 'GRAB AND THROW', key: 'Aim at a car, F to grab, F to throw',
    text: 'Reach an open hand toward a car until it glows. Close your fist to pull it in. Swing forward and open your hand to throw.',
    demo: (t, L, R) => { L.on = false; const k = (t * 0.32) % 1; const z = k < 0.3 ? -0.44 : k < 0.6 ? -0.44 + 0.14 * smooth((k - 0.3) / 0.3) : -0.3 - 0.28 * smooth(Math.min(1, (k - 0.6) / 0.14)); const c = k < 0.2 ? 0 : k < 0.3 ? (k - 0.2) * 10 : k < 0.7 ? 1 : Math.max(0, 1 - (k - 0.7) * 14); P(R, 0.26, -0.24, z, Q.R.palmDown, lerpPose(POSES.open, POSES.fist, c, mixB)); },
    check: (g) => g.stats.carHits, enemy: 'far', count: (g) => (g.stats.carHits ? 'Direct hit!' : 'Hit the robot with a car'),
  },
  {
    id: 'blast', title: 'PALM BLAST', key: 'Hold Q or E, then release',
    text: 'Show your open palm to the enemy until it charges, then push. It breaks guards and costs energy.',
    demo: (t, L, R) => { L.on = false; const k = (t * 0.55) % 1, push = k < 0.62 ? 0 : k < 0.74 ? smooth((k - 0.62) / 0.12) : 1 - smooth((k - 0.74) / 0.26); P(R, 0.15, -0.2, -0.32 - push * 0.2, Q.R.palmForward, POSES.open); },
    check: (g) => g.stats.blastHits / 2, enemy: 'far', count: (g) => `${Math.min(2, g.stats.blastHits)} / 2 blasts`,
  },
  {
    id: 'overdrive', title: 'OVERDRIVE', key: 'Hold R',
    text: 'When the gold meter on the dash is full, push both open palms out side by side and hold them there.',
    demo: (t, L, R) => { const k = smooth(Math.min(1, (t % 2.6) / 0.6)); P(L, -0.11, -0.18, -0.3 - k * 0.2, Q.L.palmForward, POSES.open); P(R, 0.11, -0.18, -0.3 - k * 0.2, Q.R.palmForward, POSES.open); },
    enter: (g) => { g.overdrive = 100; }, check: (g) => g.stats.overdrives, enemy: 'dummy',
  },
];

export class Guide {
  constructor(game) { this.g = game; this.active = false; this.i = 0; this.demoL = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), pose: POSES.open, on: false }; this.demoR = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), pose: POSES.open, on: false }; }
  get step() { return STEPS[this.i]; }
  start(at = 0) { this.active = true; this.enter(at); }
  stop() { this.active = false; this.demoL.on = this.demoR.on = false; }
  enter(i) {
    this.i = i; this.t = 0; this.scratch = {}; this.finished = 0; this.progress = 0; this.nextAttack = 1.6; this.g.guideMarks = null;
    this.g.resetStats(); this.g.energy = 100;
    const e = this.g.enemy, kind = this.step.enemy;
    if (kind) { if (!e.visible) e.spawn({ instant: true }); e.passive = true; e.hp = e.hpMax; e.windupScale = 1.55; if (!e.attacking) e.to('idle'); } else e.hide();
    this.step.enter?.(this.g);
  }
  skip() { if (this.i < STEPS.length - 1) this.enter(this.i + 1); else this.g.finishGuide(); }

  update(dt) {
    if (!this.active) return;
    const g = this.g, s = this.step, e = g.enemy;
    this.t += dt;
    if (e.visible) {
      e.hp = Math.max(e.hp, e.hpMax * 0.35); // the sparring robot never goes down
      if (e.state === 'idle') { e.wantDist = s.enemy === 'far' ? 8 : MELEE; if (s.enemy === 'jab' && !this.finished && (this.nextAttack -= dt) <= 0) { e.startAttack(Math.random() < 0.5 ? 'jabL' : 'jabR', 1.0); this.nextAttack = 1.5; } }
    }
    g.energy = Math.max(g.energy, 60); g.hp = Math.max(g.hp, 60);
    if (!this.finished) {
      this.progress = Math.min(1, Math.max(0, s.check(g, dt, this.scratch)));
      if (this.progress >= 1) { this.finished = 0.001; s.done?.(g); g.audio.play('good', { gain: 0.6, vary: 0 }); }
    } else if ((this.finished += dt) > (s.id === 'overdrive' ? 3 : 1.15)) this.skip();
    this.demoL.on = this.demoR.on = false;
    if (!this.finished) s.demo(this.t, this.demoL, this.demoR);
  }
}
