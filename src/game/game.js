// Game flow and combat. Runs identically for VR hands, controllers and desktop input.
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { createHologram, createUber, U } from '../gfx/materials.js';
import { createCockpit } from '../gfx/cockpit.js';
import { HandRig } from '../gfx/hands.js';
import { TextPanel, PokeButton, createBar, createThreatRing, fitText, wrapText, plate, FONT, FONT_TITLE } from '../gfx/hud.js';
import { createOrb, createBeam, createFade, createVortex, createOverdrive } from '../gfx/energy.js';
import { buildMech, createRigidMesh, createRigidSkeleton, MechPoser, createPose, BONES, BONE, STANDARD } from '../gfx/mech.js';
import { GATE } from '../gfx/world.js';
import { PilotArm } from '../gfx/arm.js';
import { coarse } from '../gfx/builder.js';
import { createHangar } from '../gfx/hangar.js';
import { Cinema, launchShots, entranceShots, finisherShots } from './cinema.js';
import { PilotInput, ORIENT } from '../xr/input.js';
import { HandEvents, TUNING, isGuard, isOverdrivePose } from '../xr/gestures.js';
import { ArmSolver, Follower } from '../xr/body.js';
import { createJointSet, poseHand } from '../xr/syntheticHand.js';
import { Enemy, MELEE } from './enemy.js';
import { Guide, STEPS } from './guide.js';
import { EYE_HEIGHT, HAND_SCALE, FIST_RADIUS, ROBOT_REST, pilotToRobot, pilotDirToRobot } from './mapping.js';
import { Controls } from './controls.js';
import { OPPONENTS, ATTACKS, POWER, VENT, HORN_WAIT, PLAYER_MAX_HP, ENERGY_MAX, OVERDRIVE_MAX, BLAST_COST, punchDamage, resolveIncoming, fightScore } from './combat.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const damp = THREE.MathUtils.damp, clamp = THREE.MathUtils.clamp;
const _a = V(), _b = V(), _c = V(), _w = V(), _q = new THREE.Quaternion(), _qq = new THREE.Quaternion(), _m = new THREE.Matrix4(), _e = new THREE.Euler();
const EYE = V(0, EYE_HEIGHT, 0), FWD = V(0, 0, -1), GONE = new THREE.Matrix4().makeScale(0, 0, 0);
const store = { get: (k) => { try { return localStorage.getItem('robowar.' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('robowar.' + k, v); } catch { /* private mode */ } } };

export class Game {
  constructor({ scene, camera, world, cars, fx, audio, detail, assets }) {
    Object.assign(this, { scene, camera, world, cars, fx, audio, assets });
    this.tuning = TUNING;
    this.cab = new THREE.Group(); this.cab.position.copy(EYE); scene.add(this.cab);
    this.cockpit = createCockpit(detail, assets); this.cab.add(this.cockpit.group);
    this.rig = new THREE.Group(); this.cab.add(this.rig); this.rig.add(camera);
    this.input = new PilotInput(this.rig, camera);
    this.events = [new HandEvents(), new HandEvents()];

    // Hands: pilot gloves, robot hands, guide ghosts
    const gloveMat = createUber(detail, { wet: 0, detailScale: 7, soft: true }), robotMat = createUber(detail, { wet: 0.25, detailScale: 1.4 });
    this.gloves = ['left', 'right'].map((s) => new HandRig('glove', s, gloveMat));
    const armMat = createUber(detail, { maps: { uvScale: 1 }, wet: 0.3, detailScale: 1.1 }); // maps without textures: detail is projected from the shape
    this.robots = ['left', 'right'].map((s) => new HandRig('robot', s, robotMat, { geometry: assets.arm.lods[0], material: armMat }));
    this.ghostMat = createHologram({ opacity: 0.6, lines: 420 });
    this.ghosts = ['left', 'right'].map((s) => new HandRig('glove', s, this.ghostMat));
    for (const r of [...this.gloves, ...this.robots, ...this.ghosts]) this.cab.add(r.mesh);
    for (const r of this.robots) this.cab.add(r.arm.mesh);
    this.ghosts.forEach((g) => { g.mesh.renderOrder = 30; g.mesh.visible = false; });
    this.ghostJoints = [createJointSet(), createJointSet()];
    this.arm = [0, 1].map((i) => ({ wrist: V(ROBOT_REST.x + (i ? 0.8 : -0.8), ROBOT_REST.y, ROBOT_REST.z), prev: V(), vel: V(), fist: V(), fistPrev: V(), palm: V(), follow: new Follower(), body: new ArmSolver(i ? 1 : -1), dir: V(0, 0.4, -1).normalize(), quat: new THREE.Quaternion(), target: V(), hold: 0, whoosh: 0, car: null, aimCar: null, seekCar: null, dwell: 0, aimFor: 0, contact: false }));
    this.shoulders = [V(-1.85, -1.25, 0.3), V(1.85, -1.25, 0.3)];

    // The player's own robot: full size on the title screen, a live hologram on the console in play
    this.selfSkeleton = createRigidSkeleton(BONES); this.selfPoser = new MechPoser(); this.selfPose = createPose();
    const selfGeo = buildMech('player');
    this.heroGlow = uniform(1); this.heroRoot = new THREE.Matrix4(); this.heroAt = { x: 0, z: -9, yaw: Math.PI - 0.35 }; this.wake = this.wakeTo = 1; this.wakeGlow = false; this.working = true; this.ear = EYE.clone();
    const uber = createUber(detail, { glow: this.heroGlow }), uberMirror = createUber(detail, { mirror: true, glow: this.heroGlow }), K = assets.arm, armMirror = createUber(detail, { maps: { uvScale: 1 }, mirror: true, detailScale: 1.1 });
    this.hero = createRigidMesh(selfGeo, uber, this.selfSkeleton);
    this.heroMirror = createRigidMesh(selfGeo, uberMirror, this.selfSkeleton); this.heroMirror.scale.y = -1; this.heroMirror.renderOrder = -20;
    this.mini = createRigidMesh(coarse(selfGeo, 0.09), createHologram({ opacity: 0.5, lines: 900 }), this.selfSkeleton); this.mini.renderOrder = 28;
    scene.add(this.hero, this.heroMirror); this.cab.add(this.mini);
    this.heroArms = [-1, 1].map((i) => { // the same arms the pilot sees, fitted to the full-size robot
      const real = new PilotArm(i, K.lods[0], armMat, 0.84), far = new PilotArm(i, K.lods[1], armMirror, 0.84), pivot = new THREE.Group(), flip = new THREE.Group(); pivot.matrixAutoUpdate = false; far.mesh.renderOrder = -20;
      pivot.add(real.mesh); flip.scale.y = -1; const under = new THREE.Group(); under.matrixAutoUpdate = false; under.add(far.mesh); flip.add(under); scene.add(pivot, flip); return { real, far, pivot, under, flip };
    });
    this.hangar = createHangar(scene, { detail, uber, uberMirror, assets });

    this.enemy = new Enemy(scene, detail, {
      telegraph: (k, d, side) => this.onTelegraph(k, d, side), impact: (k, side) => this.onImpact(k, side), orb: (p) => this.onOrb(p),
      step: (p, k) => { this.fx.puff(p, 2, { size: 0.7, speed: 0.9, life: 0.8, color: [0.2, 0.21, 0.22] }); this.fx.splash(p, this.enemy.o.id === 'mark5' ? 1.5 : 1); this.audio.play('step', { gain: 0.55 * k, pos: this.rel(p) }); },
      ko: () => this.onKO(), arrived: () => { this.audio.play('horn', { gain: 0.8, vary: 0.02 }); if (!this.cinema.active) this.say(this.enemy.o.name, this.enemy.o.tagline, 2.2, '#ff7a2a'); this.fx.ring(_a.copy(this.enemy.pos).setY(0.08).clone(), 8, [1, 0.5, 0.2], 0.7, true); },
      roar: (p) => this.onRoar(p),
    }, assets);

    // Energy
    this.palmOrbs = [createOrb([0.15, 0.65, 1]), createOrb([0.15, 0.65, 1])];
    this.shots = Array.from({ length: 4 }, () => ({ ...createOrb([0.12, 0.6, 1]), live: false, pos: V(), vel: V(), t: 0 }));
    this.enemyOrb = { ...createOrb([1, 0.25, 0.06]), live: false, pos: V(), vel: V(), t: 0, deflected: false };
    this.vortices = [createVortex([0.2, 0.7, 1]), createVortex([0.2, 0.7, 1]), createVortex([1, 0.3, 0.06], 40)]; // left palm, right palm, enemy
    this.trails = [...this.shots, this.enemyOrb].map((_, i) => createBeam(i < 4 ? [0.12, 0.6, 1] : [1, 0.25, 0.06], { taper: 0.05 }));
    this.beam = createOverdrive([1, 0.6, 0.12]); this.tractors = [createBeam([0.2, 0.75, 1], { jag: 0.5 }), createBeam([0.2, 0.75, 1], { jag: 0.5 })];
    this.energyFx = [...this.palmOrbs, ...this.shots, this.enemyOrb, this.beam, ...this.tractors, ...this.vortices, ...this.trails];
    for (const o of this.energyFx) scene.add(o.mesh);
    this.fade = createFade(); this.cab.add(this.fade.mesh);

    this.buildHud(); this.buildControls();
    this.guide = new Guide(this); this.cinema = new Cinema(this); this.scenes = store.get('scenes') !== '0'; this.launched = false; this.boot = 9;
    this.state = 'attract'; this.t = 0; this.timeScale = 1; this.slowFor = 0; this.warm = 0; this.paused = false;
    this.level = 0; this.best = +(store.get('best') || 0); this.score = 0;
    this.hp = PLAYER_MAX_HP; this.energy = ENERGY_MAX; this.overdrive = 0; this.beamT = 0; this.odHold = 0;
    this.guard = false; this.guardAge = 9; this.guardOff = 9; this.combo = 0; this.comboT = 0; this.alarm = 0; this.shake = 0;
    this.threat = null; this.lostT = 0; this.resetStats();
    this.enterAttract();
  }

  // ------------------------------------------------------------------ HUD
  buildHud() {
    const add = (m, x, y, z, rx = 0, ry = 0) => { m.position.set(x, y, z); m.rotation.set(rx, ry, 0, 'YXZ'); this.cab.add(m); return m; };
    this.enemyName = new TextPanel(0.8, 0.075, { px: 1100 }); add(this.enemyName.mesh, 0, 0.385, -1.25);
    this.enemyBar = createBar(0.8, 0.028, [1, 0.28, 0.05], { segments: 32 }); add(this.enemyBar.mesh, 0, 0.332, -1.25);
    this.msg = new TextPanel(1.15, 0.3, { px: 900 }); add(this.msg.mesh, 0, 0.16, -1.33);
    this.guidePanel = new TextPanel(1.02, 0.3, { px: 1050 }); add(this.guidePanel.mesh, 0, 0.475, -1.15, 0.3);
    this.guideBar = createBar(0.9, 0.012, [0.15, 0.85, 1], { segments: 1 }); add(this.guideBar.mesh, 0, 0.318, -1.1, 0.3); this.guideBar.mesh.visible = false;
    this.comboPanel = new TextPanel(0.34, 0.15, { px: 900 }); add(this.comboPanel.mesh, 0.5, 0.1, -1.15, 0, -0.35);
    this.chips = [-1, 1].map((s) => { const p = new TextPanel(0.17, 0.042, { px: 2000 }); add(p.mesh, s * 0.575, -0.111, -0.6285, -0.2, -s * 0.35); return p; });
    this.ring = createThreatRing(); add(this.ring.mesh, 0, 0, -1.3); this.ring.mesh.visible = false;
    this.ringLabel = new TextPanel(0.42, 0.07, { px: 1100 }); add(this.ringLabel.mesh, 0, 0, -1.29);
    const btn = (label, o, x, y, z, rx, ry = 0) => { const b = new PokeButton(label, o); add(b.group, x, y, z, rx, ry); return b; };
    this.btnA = btn('FIGHT', { w: 0.23, h: 0.095 }, -0.135, -0.14, -0.44, -0.3, 0.12);
    this.btnB = btn('HAND GUIDE', { w: 0.23, h: 0.095, accent: '#5fd0ff' }, 0.135, -0.14, -0.44, -0.3, -0.12);
    this.btnC = btn('PAUSE', { w: 0.12, h: 0.045, accent: '#9fb4c2' }, -0.6, -0.394, -0.438, -1.05, 0.25);
    this.btnD = btn('RECENTER', { w: 0.12, h: 0.045, accent: '#9fb4c2' }, 0.6, -0.394, -0.572, -1.05, -0.25);
    this.buttons = [this.btnA, this.btnB, this.btnC, this.btnD];
    this.panels = [this.enemyName, this.msg, this.guidePanel, this.comboPanel, ...this.chips, this.ringLabel];
    for (const p of [this.enemyName, this.msg, this.guidePanel, this.comboPanel, this.ringLabel]) { p.opacity.value = 0; p.show(false); }
    this.enemyBar.mesh.visible = false; this.msgT = 0;
  }

  // ------------------------------------------------------------------ cockpit controls
  buildControls() {
    const k = this.cockpit, saved = (id) => { try { return JSON.parse(store.get('ctl.' + id)); } catch { return null; } };
    const C = this.controls = new Controls(k.spec, (id, v) => this.onControl(id, v), { power: 1, screens: k.monitors.map((m) => m.home) });
    this.ventWait = this.hornWait = 0; this.tip = new TextPanel(0.2, 0.058, { px: 1700, order: 46 }); this.tip.opacity.value = 0; this.tip.show(false); this.cab.add(this.tip.mesh); this.panels.push(this.tip);
    for (const s of C.switches.list) { if (saved(s.name) === false) { s.on = false; s.angle = 0.17; } } this.audio.setMusicOn(this.switchOn('MUSIC')); k.cabin.value = this.switchOn('CABIN') ? 1 : 0;
    C.screens.forEach((p, i) => { const at = saved(p.id); if (Array.isArray(at) && at.length === 3 && at.every(Number.isFinite)) { p.set(_a.set(...at)); for (let n = 0; n < 60; n++) k.place(i, p.pos, 0.05); } });
    this.input.onClick = () => { if (C.hot === null || this.cinema.active) return false; C.operate(C.hot, this.input.head.pos); return true; }; // a click on a control is never a punch, even while another control is still moving
  }
  switchOn(name) { return this.controls.switches.list.find((s) => s.name === name).on; }
  get mode() { return POWER[this.controls.power.stop]; }
  buzz(i, k = 0.4, ms = 25) { this.input.hands[i].pad?.hapticActuators?.[0]?.pulse?.(k, ms); }

  onControl(id, v) {
    const C = this.controls, i = C.hand.findIndex((s) => s.held?.id === id || (id === 'grab' && s.held?.id === v)); if (i >= 0) this.buzz(i, id === 'grab' ? 0.3 : 0.7, id === 'grab' ? 15 : 35);
    if (id === 'grab') return this.audio.play('click', { gain: 0.35, rate: 0.7 });
    if (id === 'screenL' || id === 'screenR') return store.set('ctl.' + id, JSON.stringify(v.toArray().map((x) => +x.toFixed(3))));
    if (id === 'power') { this.audio.play('click', { gain: 0.8, rate: 0.8 }); return this.audio.play('charge', { gain: 0.22, rate: [1.4, 1, 0.7][v] }); }
    if (id === 'vent') {
      if (this.ventWait > 0 || this.paused) return this.audio.play('click', { gain: 0.6, rate: 0.5 });
      this.ventWait = VENT.wait; this.energy = Math.min(ENERGY_MAX, this.energy + VENT.energy); this.stats.vents++; this.audio.play('whoosh', { gain: 1, rate: 0.55 }); this.audio.play('charge', { gain: 0.35 });
      for (const s of [-1, 1]) this.fx.puff(_a.set(s * 1.15, EYE_HEIGHT - 0.35, -0.7), 7, { size: 0.8, speed: 1.6, life: 1.3, color: [0.75, 0.8, 0.84] }); return undefined;
    }
    if (id === 'horn') { // a challenge: an enemy that was biding its time attacks at once
      if (this.hornWait > 0) return undefined; this.hornWait = HORN_WAIT; this.audio.play('horn', { gain: 0.8, rate: 1.25, vary: 0.02 }); this.stats.horns++; if (this.state === 'fight' && !this.paused && this.enemy.state === 'idle') { this.enemy.rest = Math.min(this.enemy.rest, 0.05); this.say('CHALLENGED', '', 0.8, '#ff9a3a'); } return undefined;
    }
    this.audio.play('click', { gain: 0.8 }); store.set('ctl.' + id, String(v)); if (id === 'MUSIC') this.audio.setMusicOn(v); return undefined;
  }

  updateControls(dt) {
    const C = this.controls, k = this.cockpit, I = this.input, desk = I.mode === 'desktop', enabled = !this.cinema.active && this.boot > 0.9 && !this.arm.some((a) => a.car);
    this.ventWait = Math.max(0, this.ventWait - dt * (this.paused ? 0 : 1)); this.hornWait = Math.max(0, this.hornWait - dt);
    const tips = I.hands.map((h) => (h.tracked && !h.fist && h.speed < 0.9 && h.curls[0] < 0.4 && h.curls[2] + h.curls[3] > 0.6 ? h.pos[9] : null));
    C.update(I.hands, dt, { enabled, tips, ray: desk ? I.ray : null }); const J = C.job; I.desk.use = J ? { i: J.hand, p: J.c.grip(_a).clone(), poke: J.sw !== undefined } : null;
    k.pose(C, this.ventWait > 0 ? 0.05 : 1.3 + Math.sin(U.time.value * 4) * 0.25); C.screens.forEach((p, i) => k.place(i, p.pos, dt));
    k.cabin.value = damp(k.cabin.value, this.switchOn('CABIN') ? 1 : 0, 7, dt); U.lamps.value = damp(U.lamps.value, this.switchOn('LIGHTS') && this.boot > 1 && this.state !== 'lost' ? 1 : 0, 9, dt); k.wiper(this.paused ? 0 : dt, this.switchOn('WIPERS') && this.boot > 1);
    // A small note at whatever a hand is about to use
    const h = C.hot, s = typeof h === 'number' ? C.switches.list[h] : null, show = h !== null && enabled; this.tip.show(show); if (!show) return;
    const wait = Math.ceil(this.ventWait), text = s ? [s.name, s.on ? 'On' : 'Off'] : h === 'globe' ? ['YOUR ROBOT', 'Swipe to spin'] : { power: ['POWER: ' + this.mode.label, ['Hits harder, takes more', 'Balanced', 'Takes less, charges faster'][C.power.stop]], vent: ['VENT', wait ? `Ready in ${wait} s` : `Pull for ${VENT.energy} energy`], horn: ['HORN', 'Pull to provoke an attack'] }[h.id] || ['SCREEN', desk ? 'Drag to move' : 'Close your hand to move'];
    _a.copy(s ? s.pivot : h === 'globe' ? C.globe.at : h.grip(_b)); _a.y += s ? 0.055 : h.size ? -0.115 : h === 'globe' ? 0.11 : h.id === 'horn' ? -0.085 : 0.075; this.tip.mesh.position.copy(_a).multiplyScalar(0.97); this.tip.mesh.quaternion.setFromRotationMatrix(_m.lookAt(I.head.pos, _a, _c.set(0, 1, 0)));
    this.tip.set(text.join('|'), (c, w, hh) => { plate(c, 4, 4, w - 8, hh - 8, { fill: 'rgba(5,10,14,.92)', stroke: '#5fd0ff', cut: 18, lw: 4 }); c.fillStyle = '#fff'; fitText(c, text[0], FONT, hh * 0.4, w * 0.86, '700'); c.fillText(text[0], w / 2, hh * 0.33); c.fillStyle = '#9fdcf2'; fitText(c, text[1], FONT, hh * 0.3, w * 0.88, '500'); c.fillText(text[1], w / 2, hh * 0.71); });
  }

  say(title, sub = '', secs = 1.6, color = '#ffffff') {
    this.msgT = secs; this.msg.show(true);
    this.msg.set(title + '|' + sub + color, (c, w, h) => {
      c.strokeStyle = 'rgba(4,7,10,.88)'; c.lineJoin = 'round'; c.fillStyle = color;
      const s = fitText(c, title, FONT_TITLE, sub ? 128 : 150, w * 0.96); const y = h * (sub ? 0.36 : 0.5); c.lineWidth = 20; c.strokeText(title, w / 2, y); c.fillText(title, w / 2, y);
      if (sub) { c.fillStyle = '#dfe8ee'; fitText(c, sub, FONT, 54, w * 0.94, '700'); const y2 = h * 0.36 + s * 0.5 + 44; c.lineWidth = 15; c.strokeText(sub, w / 2, y2); c.fillText(sub, w / 2, y2); }
    });
  }
  setButtons(a, b, c, d) {
    [a, b, c, d].forEach((x, i) => { const B = this.buttons[i]; B.enabled = !!x; if (x) { B.setLabel(x[0], x[2] || ''); B.onPress = () => { this.audio.play('click', { gain: 0.7 }); x[1](); }; } });
  }

  // ------------------------------------------------------------------ states
  go(state) { this.state = state; this.t = 0; }
  resetStats() { this.stats = { hits: 0, blocks: 0, parries: 0, dodges: 0, carHits: 0, blastHits: 0, overdrives: 0, vents: 0, horns: 0, maxCombo: 0, time: 0 }; }

  enterAttract() {
    this.conceal();
    if (this.cinema.active) { this.cinema.done = null; this.cinema.finish(); }
    U.lamps.value = 0; this.controls.release();
    this.go('attract'); this.wake = this.wakeTo = 1; this.heroGlow.value = 1; this.working = true; this.boot = 9; this.guide.stop(); this.enemy.hide(); this.threat = null; this.cab.visible = false; this.showHero(true); this.hangar.group.visible = true; this.cars.resetAll();
    this.rig.remove(this.camera); this.scene.add(this.camera); this.audio.setMusic(0); this.fade.k.value = 0; this.paused = false; this.timeScale = 1;
    this.clearAction();
  }

  enterPlay() {
    this.conceal();
    this.cab.visible = true; this.showHero(false);
    this.rig.add(this.camera); this.camera.position.set(0, 0, 0); this.camera.quaternion.identity();
    this.warm = 4; this.fade.k.value = 1; this.needCalibrate = true;
    this.hp = PLAYER_MAX_HP; this.energy = ENERGY_MAX; this.overdrive = 0;
    const inside = () => { this.hangar.group.visible = false; this.startBoot(() => (store.get('guideDone') ? this.toMenu() : this.startGuide())); };
    if (!this.scenes || this.launched) return inside();
    this.launched = true; this.go('launch'); this.msgT = 0; this.msg.show(false); this.setButtons(null, null, null, null); this.hangar.group.visible = true; this.cinema.play(launchShots(this), inside);
  }
  /** The cockpit wakes up around the pilot: lamps stutter on, screens sweep open, monitor arms unfold. */
  startBoot(then) {
    this.go('boot'); this.boot = 0; this.bootThen = then; this.msgT = 0; this.msg.show(false); this.setButtons(null, null, null, null);
    const k = this.cockpit; k.power.value = 0; k.screens.value = 0; for (const m of k.monitors) { m.k = 0; m.moving = true; } k.update(0, 0); this.audio.play('boot', { gain: 0.7 });
  }
  showHero(on) { this.hero.visible = this.heroMirror.visible = on; for (const a of this.heroArms) a.pivot.visible = a.flip.visible = on; }

  recenter() { this.input.calibrate(); this.audio.play('click', { gain: 0.6 }); }

  toMenu() {
    this.go('menu'); this.guide.stop(); this.enemy.hide(); this.threat = null; this.combo = 0; this.hp = PLAYER_MAX_HP; this.audio.setMusic(0.16); this.clearAction(); this.cars.resetAll();
    this.say('ROBO WAR XR', this.best ? `Best score ${this.best.toLocaleString()}` : 'Four machines stand between you and the gate', 9999, '#ffb01c');
    this.menuButtons();
  }
  menuButtons() {
    this.setButtons(['FIGHT', () => { this.level = 0; this.score = 0; this.startFight(); }], ['HAND GUIDE', () => this.startGuide()], [this.scenes ? 'SCENES ON' : 'SCENES OFF', () => { this.scenes = !this.scenes; store.set('scenes', this.scenes ? '1' : '0'); this.menuButtons(); }], ['RECENTER', () => this.recenter()]);
  }

  startGuide() {
    this.go('guide'); this.msgT = 0; this.msg.show(false); this.hp = PLAYER_MAX_HP; this.clearAction(); this.cars.resetAll(); this.enemy.setOpponent(OPPONENTS[0]); this.audio.setMusic(0.1);
    this.guide.start(0);
    this.setButtons(null, null, ['SKIP STEP', () => this.guide.skip()], ['EXIT GUIDE', () => this.finishGuide(false)]);
  }
  finishGuide(done = true) {
    store.set('guideDone', '1'); this.guide.stop(); this.threat = null; this.enemy.hide(); this.toMenu();
    if (done) this.say('LINK COMPLETE', 'You are ready. Press FIGHT.', 9999, '#5fd0ff');
  }

  startFight() {
    const o = OPPONENTS[this.level];
    this.go('intro'); this.resetStats(); this.clearAction(); this.cars.resetAll(); this.hp = PLAYER_MAX_HP; this.energy = ENERGY_MAX; this.overdrive = Math.min(this.overdrive, 40); this.combo = 0;
    this.enemy.setOpponent(o); this.enemy.spawn(); this.enemyBar.lag.value = this.enemyBar.value.value = 1;
    this.say(`ROUND ${this.level + 1}`, 'Something is coming through the gate', 2.4); this.audio.play('horn', { gain: 0.5, rate: 0.8 }); this.audio.setMusic(0.34); U.portal.value = 2.4;
    this.fx.glow(V(0, GATE.y, GATE.z + 2), 34, [1, 0.45, 0.1], 0.9);
    this.setButtons(null, null, ['PAUSE', () => this.pause()], ['RECENTER', () => this.recenter()]);
    if (this.scenes) this.cinema.play(entranceShots(this), () => { this.msgT = 0; this.enemy.rest = Math.max(this.enemy.rest, 1.7); });
  }

  pause() {
    if (this.cinema.active) this.cinema.skip();
    if (this.paused || !['fight', 'intro'].includes(this.state)) return;
    this.paused = true; this.say('PAUSED', '', 9999);
    this.setButtons(['RESUME', () => this.resume()], ['QUIT', () => { this.paused = false; this.toMenu(); }], null, ['RECENTER', () => this.recenter()]);
  }
  resume() { this.paused = false; this.say('FIGHT', '', 0.8, '#ffb01c'); this.setButtons(null, null, ['PAUSE', () => this.pause()], ['RECENTER', () => this.recenter()]); }

  onKO() {
    this.slowFor = 1.5; this.audio.play('heavy', { gain: 1, rate: 0.7 }); this.threat = null; this.enemyOrb.live = false; this.enemyOrb.mesh.visible = false;
    if (this.state === 'guide') return;
    this.go('ko'); this.say('KNOCKOUT', '', 2.6, '#ffb01c'); if (this.scenes) this.cinema.play(finisherShots(this, this.level === OPPONENTS.length - 1), null);
    this.score += fightScore({ hpLeft: this.hp, seconds: this.stats.time, maxCombo: this.stats.maxCombo, parries: this.stats.parries });
  }
  lose() {
    this.go('lost'); this.slowFor = 1.2; this.threat = null; this.enemy.to('taunt'); this.audio.play('explode', { gain: 0.9 }); this.audio.setMusic(0.06); this.saveBest();
    this.say('SYSTEMS DOWN', `${this.enemy.o.name} wins this one`, 9999, '#ff4a2a');
    this.setButtons(['REMATCH', () => { this.score = 0; this.startFight(); }], ['MENU', () => this.toMenu()], null, ['RECENTER', () => this.recenter()]);
  }
  saveBest() { if (this.score > this.best) { this.best = this.score; store.set('best', String(this.score)); return true; } return false; }

  // ------------------------------------------------------------------ helpers
  rel(p) { return _c.copy(p).sub(this.ear); }                  // world -> listener-relative, for audio
  toWorld(p, out) { return out.copy(p).add(this.cab.position); }
  canFight() { return !this.paused && !this.cinema.active && (this.state === 'fight' || this.state === 'intro' || this.state === 'ko' || (this.state === 'guide' && this.guide.i > 0)); }
  /** Ends everything in flight before a new state: beam, blasts, orbs, held cars, warnings. The caller resets the cars. */
  clearAction() {
    this.arm.forEach((a) => { a.car = a.aimCar = a.seekCar = null; a.dwell = 0; }); this.beamT = 0; this.odHold = 0; this.beam.hide(); this.tractors.forEach((t) => t.hide());
    for (const s of [...this.shots, this.enemyOrb]) { s.live = false; s.mesh.visible = false; } [...this.trails, ...this.vortices].forEach((t) => { t.mesh.visible = false; }); this.threat = null; this.slowFor = 0;
  }
  addCombo() { this.combo++; this.comboT = 2; this.stats.maxCombo = Math.max(this.stats.maxCombo, this.combo); this.stats.hits++; }
  hurtEnemy(dmg, at, force, zone) { const d = this.enemy.damage(dmg * this.mode.deal, at, force, zone); if (d) this.overdrive = Math.min(OVERDRIVE_MAX, this.overdrive + d * 0.6); return d; }

  // ------------------------------------------------------------------ enemy events
  onTelegraph(kind, dur, side) {
    if (!kind) { this.threat = null; return; }
    this.threat = { kind, t: 0, dur, x: kind === 'slam' || kind === 'orb' ? 0 : side === 0 ? 0.17 : -0.17, y: kind === 'slam' ? 0.12 : 0 };
    this.audio.play('alarm', { gain: 0.34, rate: kind === 'slam' ? 0.8 : 1, vary: 0 }); this.audio.play('whoosh', { gain: 0.4, rate: 0.6, pos: this.rel(this.enemy.world.chest) });
    this.ringLabel.set(ATTACKS[kind].label, (c, w, h) => { plate(c, 3, 3, w - 6, h - 6, { fill: 'rgba(20,8,3,.85)', stroke: '#ff7a2a', cut: 14 }); c.fillStyle = '#fff'; fitText(c, ATTACKS[kind].label, FONT, h * 0.62, w * 0.88, '700'); c.fillText(ATTACKS[kind].label, w / 2, h * 0.54); });
  }

  onRoar(p) { this.audio.play('roar', { gain: 0.9, rate: { rivet: 1.15, kraken: 0.95, overlord: 0.85, mark5: 0.62 }[this.enemy.o.id], pos: this.rel(p) }); this.shake = Math.max(this.shake, 0.5); this.fx.ring(p.clone(), 5, [0.6, 0.55, 0.5], 0.5); }

  onImpact(kind, side = 0) {
    this.threat = null;
    if (this.state !== 'fight' && this.state !== 'guide') return null;
    const l = this.input.lean, r = resolveIncoming({ attack: kind, baseDamage: this.enemy.o.damage, guard: this.guard, guardAge: this.guardAge, leanX: l.x, duckY: l.y, leanThreshold: TUNING.leanX, duckThreshold: TUNING.duckY });
    const at = _a.set(kind === 'slam' || kind === 'orb' ? 0 : side === 0 ? 0.35 : -0.35, EYE_HEIGHT - 0.05, -1.75).clone();
    if (r.result === 'dodge') { this.stats.dodges++; this.audio.play('whoosh', { gain: 0.9 }); this.say('DODGED', '', 0.7, '#8fe3ff'); this.overdrive = Math.min(OVERDRIVE_MAX, this.overdrive + 5); }
    const hx = clamp(0.5 - at.x * 0.5, 0.2, 0.8); this.cockpit.uHitAt.value.set(hx, kind === 'slam' ? 0.75 : 0.5);
    if (r.result === 'parry') { this.stats.parries++; this.audio.play('parry', { gain: 0.9 }); this.cockpit.uParry.value = 1; this.cockpit.uShieldHit.value = 1; this.fx.burst(at, 0.75, [1, 0.82, 0.36]); this.say('PARRY', 'Strike now', 1.1, '#ffd34d'); this.overdrive = Math.min(OVERDRIVE_MAX, this.overdrive + 16); }
    else if (r.result === 'block') { this.stats.blocks++; this.audio.play('shield', { gain: 0.9 }); this.audio.play('punch', { gain: 0.45, rate: 0.7 }); this.cockpit.uShieldHit.value = 1; this.cockpit.uParry.value = 0; this.fx.spark(at, 18, { color: [0.4, 0.8, 1], speed: 7 }); this.fx.crackle(at, 0.6, 3); this.fx.flashLight(at, [0.3, 0.7, 1], 5, 0.25); this.hurtPlayer(r.damage, 0.25); }
    else { this.audio.play(kind === 'slam' ? 'heavy' : 'punch', { gain: 1, rate: 0.8 }); this.audio.play('clang', { gain: 0.5, rate: 0.7 }); this.fx.glow(at, 1.3, [0.8, 0.36, 0.14], 0.16); this.fx.spark(at, 40, { speed: 8, dir: V(0, 0.2, 0.6) }); this.fx.embers(at, 14); this.fx.flashLight(at, [1, 0.5, 0.2], 5, 0.3); this.hurtPlayer(r.damage, 1); }
    return r.result;
  }
  hurtPlayer(d, k) {
    this.alarm = Math.max(this.alarm, k); this.shake = Math.max(this.shake, k); if (k > 0.5) this.combo = 0;
    this.hp = Math.max(0, this.hp - d * this.mode.take); if (this.hp === 0 && this.state === 'fight') this.lose();
  }
  onOrb(p) { const o = this.enemyOrb; o.live = true; o.deflected = false; o.t = 0; o.pos.copy(p); o.vel.subVectors(_a.set(0, EYE_HEIGHT - 0.15, -0.9), p).divideScalar(1.05); this.audio.play('blast', { gain: 0.6, rate: 0.6, pos: this.rel(p) }); this.threat = { kind: 'orb', t: 0, dur: 0.95, x: 0, y: 0 }; return null; }

  // ------------------------------------------------------------------ frame
  /** dt: real seconds. The input object has already been updated. */
  update(dt) {
    if (this.shown) this.conceal();
    this.slowFor = Math.max(0, this.slowFor - dt);
    this.timeScale = this.paused ? 0 : damp(this.timeScale || 0.01, this.slowFor > 0 ? 0.28 : 1, 9, dt);
    const g = dt * this.timeScale; U.time.value += g; this.t += dt;
    U.portal.value = damp(U.portal.value, 1, 1.4, dt);
    if (this.state === 'attract') { this.updateHero(dt); this.updateAttract(dt); this.cars.update(g); this.fx.update(g); this.updateBlobs(); return; }

    if (this.needCalibrate && (this.input.mode === 'desktop' || this.input.head.pos.lengthSq() > 0.0001)) { this.input.calibrate(); this.needCalibrate = false; }
    this.updateControls(dt);
    this.updateArms(dt);
    this.flow(dt);
    if (this.canFight()) this.combat(dt, g); else { this.tractors.forEach((t) => t.hide()); this.palmOrbs.forEach((o) => { o.mesh.visible = false; }); this.vortices.forEach((v) => { v.mesh.visible = false; }); this.guard = false; }
    if (g > 0) { this.guide.update(g); this.enemy.update(g, { canAttack: this.state === 'fight' && this.lostT < 1.2, playerHoldsCar: this.arm.some((a) => a.car) }); this.cars.update(g); this.updateShots(g); this.fx.update(g); }
    this.updateHeld(g); this.updateGlow(g);
    this.cinema.active ? this.updateHero(dt) : this.updateMini();
    this.updateHud(dt);
    this.updateBlobs();
    this.cinema.update(dt);
    if (this.state === 'boot' && this.boot > 1.7) { const f = this.bootThen; this.bootThen = null; f?.(); }
    this.warmup(dt);
  }

  /** Compiles every material while the page still shows its loading line, so play starts without a black pause. */
  async prewarm(compile) {
    this.reveal(); try { await compile(); } catch (e) { console.warn('Early compile skipped:', e); } // play still works, it only starts slower
    this.conceal();
  }
  /** Shows every object in the scene, wherever the camera points, until conceal(). */
  reveal() { this.shown = []; this.scene.traverse((o) => { this.shown.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; }); }
  conceal() { for (const [o, v, f] of this.shown || []) { o.visible = v; o.frustumCulled = f; } this.shown = null; }
  /** The first frames of a session draw everything behind a black fade. This catches what the early compile cannot know, such as the headset's own
   *  frame format, so nothing compiles mid-fight. Runs last in update(); the next update() puts things back before any game logic. */
  warmup(dt) {
    if (this.warm > 0) { this.fade.k.value = 1; if (--this.warm > 0) this.reveal(); }
    else this.fade.k.value = Math.max(0, this.fade.k.value - dt * (this.cinema.active ? 3.6 : 1.8));
    this.fade.mesh.visible = this.fade.k.value > 0.003; if (!this.cinema.active) this.fade.mesh.position.copy(this.input.head.pos);
  }

  updateArms(dt) {
    this.input.hands.forEach((h, i) => {
      const a = this.arm[i], s = i ? 1 : -1, glide = (r) => 1 - Math.exp(-dt * r);
      const busy = this.controls.busy(i); a.hold = busy ? 1 : Math.max(0, a.hold - dt * 3); // while the pilot works a control the robot's arm waits where it was, then eases back in step
      if (h.tracked) {
        a.body.update(this.input.head.pos, h.wrist, h.quat[0], dt); a.idle = 0;
        if (!busy) { const in1 = 1 - a.hold * 0.97; a.target.lerp(pilotToRobot(h.wrist, _a), in1); a.dir.lerp(pilotDirToRobot(a.body.dir, _a), glide(30) * in1).normalize(); a.quat.slerp(h.quat[0], glide(45) * in1); }
      }
      else { a.body.reset(); a.idle = (a.idle || 0) + dt; if (a.idle > 0.4) { a.target.lerp(_a.set(s * 0.95, -1.5, -2.0), glide(2)); a.dir.lerp(_a.set(-s * 0.25, 0.35, -1).normalize(), glide(2)).normalize(); } }
      if (this.beamT > 0) a.target.lerp(_a.set(s * 0.55, -0.35, -3.0), 0.9);
      a.prev.copy(a.wrist);
      a.wrist.copy(a.follow.update(a.target, dt)); // a touch of mass, but no lag behind a steady movement
      // Fist centre in world space, stopped by the enemy's armour
      a.fistPrev.copy(a.fist);
      _b.subVectors(h.pos[11], h.pos[0]).multiplyScalar(HAND_SCALE * 0.95);
      a.fist.copy(a.wrist).add(_b).add(EYE);
      _c.copy(a.fist); this.enemy.pushOut(_c, FIST_RADIUS * 0.8); a.wrist.add(_c.sub(a.fist)); // visual only
      a.vel.subVectors(a.wrist, a.prev).divideScalar(Math.max(dt, 1e-3));
      a.palm.copy(h.normal).multiplyScalar(0.3).add(_b.multiplyScalar(0.6)).add(a.wrist).add(EYE);
      this.robots[i].drive(h, a.wrist, a.quat, HAND_SCALE, this.shoulders[i], a.dir);
      this.gloves[i].mesh.visible = h.tracked || h.lostFor < 0.25;
      if (h.tracked) this.gloves[i].update(h, _w.copy(h.wrist).add(this.controls.hand[i].snap), a.body);
      this.audio.setServo(i, this.paused ? 0 : a.vel.length());
    });
  }

  flow(dt) {
    const e = this.enemy;
    if (this.state === 'intro') { if (e.state === 'idle' && !this.cinema.active) { this.go('fight'); this.say('FIGHT', '', 1, '#ffb01c'); } }
    else if (this.state === 'fight') { if (!this.paused) this.stats.time += dt; }
    else if (this.state === 'ko') {
      if (Math.random() < dt * 7) { this.fx.spark(e.world.chest, 8, { speed: 5 }); this.fx.puff(e.world.chest, 1, { size: 1.1 }); }
      if (this.t > 2.6 && e.visible) { this.fx.explosion(e.world.chest.clone(), e.o.id === 'mark5' ? 2 : 1.5, 0x6b7075); this.fx.embers(e.world.chest, 40, { speed: 5, life: 4, spread: 1.5 }); this.audio.play('explode', { gain: 1, pos: this.rel(e.pos) }); e.hide(); this.alarm = 0.3; }
      if (this.t > 4.2) {
        const last = this.level === OPPONENTS.length - 1, rec = last && this.saveBest();
        this.go('won'); this.audio.setMusic(0.14); this.audio.play('good', { gain: 0.6 });
        this.say(last ? 'GATE CHAMPION' : 'VICTORY', `Score ${this.score.toLocaleString()}${rec ? '   New best!' : ''}   Max combo ${this.stats.maxCombo}`, 9999, '#ffd34d');
        this.setButtons(last ? ['FIGHT AGAIN', () => { this.level = 0; this.score = 0; this.startFight(); }] : ['NEXT FIGHT', () => { this.level++; this.startFight(); }, OPPONENTS[this.level + 1].name], ['MENU', () => { this.saveBest(); this.toMenu(); }], null, ['RECENTER', () => this.recenter()]);
      }
    }
    // Hands out of view during a fight
    const lost = this.input.hands.every((h) => !h.tracked);
    this.lostT = lost ? this.lostT + dt : 0;
  }

  combat(dt, g) {
    const { left, right, head, hands } = this.input, e = this.enemy;
    // Guard
    const guard = this.beamT <= 0 && !this.arm.some((a) => a.car) && !this.controls.busy(0) && !this.controls.busy(1) && isGuard(left, right, head.pos);
    if (guard) { if (!this.guard && this.guardOff > 0.12) { this.guardAge = 0; this.audio.play('charge', { gain: 0.25, rate: 1.5 }); } this.guard = true; this.guardAge += g; this.guardOff = 0; }
    else { this.guardOff += dt; if (this.guardOff > 0.12) this.guard = false; }

    this.energy = Math.min(ENERGY_MAX, this.energy + g * this.mode.charge);
    if ((this.comboT -= g) <= 0) this.combo = 0;

    // Overdrive
    const od = this.overdrive >= OVERDRIVE_MAX && this.beamT <= 0 && isOverdrivePose(left, right, head.pos);
    this.odHold = od ? this.odHold + dt : 0;
    if (this.odHold > TUNING.overdriveHold) { this.beamT = 2.3; this.overdrive = 0; this.odHold = 0; this.stats.overdrives++; this.beamTick = 0; this.audio.play('beam', { gain: 0.85, vary: 0 }); this.say('OVERDRIVE', '', 1.2, '#ffd34d'); if (e.visible) e.stun(2.5); }
    if (this.beamT > 0) this.updateBeam(g); else this.beam.hide();

    hands.forEach((h, i) => {
      const a = this.arm[i], ev = this.events[i], r = ev.update(h, head.pos, dt), s = i ? 1 : -1;
      a.whoosh = Math.max(0, a.whoosh - dt); if (this.controls.busy(i)) { a.aimCar = a.seekCar = null; a.dwell = 0; this.palmOrbs[i].mesh.visible = this.vortices[i].mesh.visible = false; return; }
      if (r.punching && a.whoosh === 0) { a.whoosh = 0.4; this.audio.play('whoosh', { gain: 0.35 + r.punchSpeed * 0.1, rate: 0.9 }); }

      // Punch contact, swept so fast fists cannot pass through
      if (r.punching && ev.armed && !a.car && e.visible) {
        for (let k = 1; k <= 3; k++) { _b.lerpVectors(a.fistPrev, a.fist, k / 3); let z = e.hitTest(_b, FIST_RADIUS); if (z === 'torso' && this.aimedAtHead(_b, a)) z = 'head'; if (z) { this.punch(i, z, _b, r.punchSpeed); ev.armed = false; break; } }
      }

      // Grab and throw
      if (a.car) { if (r.released || (!h.fist && h.tracked)) this.throwCar(i); }
      else if (h.open && !h.palmForward && this.beamT <= 0 && head.pos.z - h.palm.z > TUNING.grabReach) {
        _a.copy(a.wrist).normalize(); const c = this.cars.pick(EYE, _a);
        a.dwell = c && c === a.seekCar ? a.dwell + dt : 0; a.seekCar = c;
        a.aimCar = c && a.dwell >= TUNING.grabAim ? c : null; a.aimFor = 0.35;
      } else if ((a.aimFor -= dt) <= 0 || h.palmForward) { a.aimCar = null; a.dwell = 0; }
      if (r.grabbed && a.aimCar && a.aimCar.state === 'rest' && h.speed < TUNING.grabSpeed) { a.car = a.aimCar; a.car.state = 'held'; a.car.glow = 1; a.grabT = 0; a.from = a.car.pos.clone(); a.fromQ = a.car.quat.clone(); a.aimCar = null; this.audio.play('zap', { gain: 0.6 }); this.audio.play('clang', { gain: 0.3, rate: 0.7, pos: this.rel(a.car.pos) }); }

      // Palm blast
      const o = this.palmOrbs[i], vx = this.vortices[i], ready = this.energy >= BLAST_COST, ch = ready && this.beamT <= 0 ? h.charge : 0;
      if (ch > 0.05 && !a.car) { o.mesh.visible = true; o.mesh.position.copy(a.palm); o.mesh.scale.setScalar(0.08 + 0.2 * ch); o.k.value = 0.4 + ch * 0.8; o.size.value = 0.6 + ch * 1.7; vx.mesh.visible = ch < 1 || h.charge >= 1; vx.mesh.position.copy(a.palm); vx.mesh.scale.setScalar(0.9); vx.k.value = 0.3 + ch * 0.9; if (ch >= 1 && Math.random() < g * 14) this.fx.crackle(a.palm, 0.42, 1, { width: 0.04, life: 0.12 }); if (ch > 0.12 && !a.chargeSnd) { a.chargeSnd = true; this.audio.play('charge', { gain: 0.3 }); } } else { o.mesh.visible = vx.mesh.visible = false; if (h.charge < 0.05) a.chargeSnd = false; }
      if (r.blast && !a.car && this.beamT <= 0) { if (ready) this.fireBlast(i); else this.audio.play('click', { gain: 0.6, rate: 0.6 }); }
    });
    for (const c of this.cars.cars) if (c.state === 'rest') c.glow = damp(c.glow, this.arm.some((a) => a.aimCar === c) ? 1 : 0, 14, dt);
  }

  /** A rising punch brushes the chest first, so judge it by where the fist is heading. */
  aimedAtHead(p, a) {
    const head = this.enemy.world.head, dir = _c.subVectors(a.fist, a.fistPrev); if (dir.z > -1e-3) return false;
    return dir.multiplyScalar((head.z - p.z) / dir.z).add(p).distanceTo(head) < 0.72;
  }

  punch(i, zone, at, speed) {
    const e = this.enemy, blocked = zone === 'guard', dmg = punchDamage(speed, zone, this.combo, blocked, e.stunned), k = clamp(speed / 3, 0.35, 1.25);
    const p = _a.copy(at).add(_b.set(0, 0, -0.35)).clone();
    this.hurtEnemy(dmg, at, blocked ? k * 0.25 : k, zone);
    if (blocked) { this.audio.play('clang', { gain: 0.8 }); this.fx.star(p, 1.6, [0.7, 0.85, 1], 0.12); this.fx.spark(p, 18, { color: [0.8, 0.85, 1], speed: 7 }); this.fx.flashLight(p, [0.6, 0.8, 1], 3, 0.14); this.combo = 0; return; }
    this.addCombo(); this.buzz(i, Math.min(1, k), 45); this.energy = Math.min(ENERGY_MAX, this.energy + 6); this.arm[i].follow.kick(_b.set((Math.random() - 0.5) * 3, 1.5, 7 * k)); // recoil runs back up the arm
    const big = speed > 2.4 || zone === 'head';
    this.audio.play(big ? 'heavy' : 'punch', { gain: 0.75 + k * 0.25 }); this.audio.play('clang', { gain: 0.35 * k });
    this.fx.hit(p, big ? Math.max(k, 0.8) : k * 0.7);
    if (big) { this.fx.shatter(p, 3, 0x6f757b, null, 0.5); this.slowFor = Math.max(this.slowFor, 0.05); }
  }

  fireBlast(i) {
    const a = this.arm[i], s = this.shots.find((x) => !x.live); if (!s) return;
    this.energy -= BLAST_COST; s.live = true; s.t = 0; s.pos.copy(a.palm);
    const n = this.input.hands[i].normal, d = _a.copy(n).setZ(Math.min(n.z, -0.4)).normalize();
    if (this.enemy.visible) { const to = _b.copy(this.enemy.world.chest).sub(a.palm).normalize(); if (to.dot(d) > 0.55) d.copy(to); }
    s.vel.copy(d).multiplyScalar(27); this.audio.play('blast', { gain: 0.8 }); this.fx.star(a.palm, 1.8, [0.3, 0.75, 1], 0.16); this.fx.ring(a.palm, 2, [0.3, 0.75, 1], 0.3); this.fx.flashLight(a.palm, [0.3, 0.7, 1], 4, 0.25); this.fx.spark(a.palm, 14, { color: [0.4, 0.8, 1], speed: 9, dir: d.clone().multiplyScalar(1.6), spread: 0.5, life: 0.35 });
  }

  updateShots(g) {
    this.shots.forEach((s, n) => {
      if (!s.live) return;
      s.t += g; s.pos.addScaledVector(s.vel, g); s.mesh.visible = true; s.mesh.position.copy(s.pos); s.mesh.scale.setScalar(0.34 + Math.sin(U.time.value * 50) * 0.03); s.size.value = 2.6; this.trails[n].k.value = 1; this.trails[n].set(s.pos, _b.copy(s.vel).multiplyScalar(-Math.min(s.t, 0.11)).add(s.pos), 0.3);
      if (Math.random() < g * 60) this.fx.spark(s.pos, 1, { color: [0.3, 0.75, 1], speed: 1.5, size: 0.03, life: 0.35 });
      const e = this.enemy, z = e.hitTest(s.pos, 0.45);
      if (z) {
        s.live = false; const wasBlocking = e.blocking; this.hurtEnemy(wasBlocking ? 6 : z === 'head' ? 13 : 11, s.pos, 1, z); if (wasBlocking) { e.stun(1.5); this.say('GUARD BREAK', '', 0.9, '#8fe3ff'); }
        this.stats.blastHits++; this.addCombo(); this.audio.play('punch', { gain: 0.8, rate: 0.8, pos: this.rel(s.pos) }); this.audio.play('zap', { gain: 0.5 }); this.fx.burst(s.pos, 1); e.shock = 0.7;
      } else if (s.t > 2.2 || s.pos.y < 0.1) { s.live = false; this.fx.burst(s.pos, 0.55); if (s.pos.y < 0.4) { this.fx.burn(s.pos, 1.3, 0.4, 8); this.fx.splash(s.pos, 1.4); } }
      if (!s.live) { s.mesh.visible = false; this.trails[n].hide(); }
    });
    const o = this.enemyOrb;
    if (o.live) {
      o.t += g; o.pos.addScaledVector(o.vel, g); o.mesh.visible = true; o.mesh.position.copy(o.pos); o.mesh.scale.setScalar(0.42 + Math.sin(U.time.value * 44) * 0.03); o.size.value = 3.4; o.col.value.set(o.deflected ? 0x2aa0ff : 0xff4012); const tr = this.trails[4]; tr.col.value.copy(o.col.value); tr.k.value = 1; tr.set(o.pos, _b.copy(o.vel).multiplyScalar(-Math.min(o.t, 0.22)).add(o.pos), 0.36);
      if (!o.deflected) {
        this.arm.forEach((a, i) => { if (!o.deflected && this.input.hands[i].fist && !this.guard && a.vel.z < -1.5 && a.fist.distanceTo(o.pos) < 1.15) { o.deflected = true; o.t = 0; o.vel.subVectors(this.enemy.world.chest, o.pos).normalize().multiplyScalar(24); this.threat = null; this.audio.play('parry', { gain: 0.8 }); this.fx.burst(o.pos, 0.8, [1, 0.8, 0.4]); this.say('RETURNED', '', 0.8, '#ffd34d'); } });
        if (!o.deflected && o.pos.z > -1.5) { o.live = false; const r = this.onImpact('orb'); if (r === 'hit') this.fx.explosion(o.pos.clone(), 0.5); }
      } else if (this.enemy.hitTest(o.pos, 0.5) || o.t > 2) { if (o.t <= 2) { this.hurtEnemy(15, o.pos, 1.4, 'torso'); this.enemy.stun(1.2); this.addCombo(); this.fx.explosion(o.pos.clone(), 0.7); this.audio.play('explode', { gain: 0.6, pos: this.rel(o.pos) }); } o.live = false; }
      if (!o.live) { o.mesh.visible = false; this.trails[4].hide(); }
    }
    // Thrown cars
    for (const c of this.cars.cars) {
      if (c.state !== 'flying' || !c.thrown) continue;
      const p = this.cars.center(c, _a), z = this.enemy.hitTest(p, 1.35);
      if (z) this.carHit(c, p.clone(), z);
    }
  }

  carHit(c, p, zone) {
    const e = this.enemy; this.cars.destroy(c, 9);
    this.hurtEnemy(e.blocking ? 14 : 24, p, 2, zone === 'guard' ? 'torso' : zone); e.stun(1.7); this.stats.carHits++; this.addCombo();
    this.fx.explosion(p, 1.15, c.color); this.audio.play('explode', { gain: 0.95, pos: this.rel(p) }); this.audio.play('clang', { gain: 0.6, rate: 0.6 }); this.slowFor = Math.max(this.slowFor, 0.28); this.say('WRECKED', '', 0.9, '#ff9a3a');
  }

  throwCar(i) {
    const a = this.arm[i], c = a.car; a.car = null; this.tractors[i].hide();
    const pv = this.input.hands[i].velocity, fwd = -pv.z;
    if (fwd > 0.45 && a.grabT > 0.25) {
      const v = V(a.vel.x * 0.4, 2.2, -(9 + fwd * 7)), p = this.cars.center(c, V());
      if (this.enemy.visible && this.enemy.alive) { // ballistic assist toward the enemy's chest
        const t = clamp(p.distanceTo(this.enemy.world.chest) / 17, 0.22, 0.7), aim = V().subVectors(this.enemy.world.chest, p).divideScalar(t); aim.y += 4.9 * t; v.lerp(aim, 0.92);
      }
      this.cars.launch(c, v, V(-2.5 - fwd, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3)); this.audio.play('whoosh', { gain: 1, rate: 0.6 });
    } else { this.cars.launch(c, V(a.vel.x * 0.3, 0, a.vel.z * 0.3), V()); c.thrown = false; }
  }

  updateHeld(g) {
    this.arm.forEach((a, i) => {
      const c = a.car, s = i ? 1 : -1; if (!c) { if (!this.canFight()) return; this.tractors[i].hide(); return; }
      a.grabT += g; const h = this.input.hands[i], k = Math.min(1, a.grabT / 0.32), kk = k * k * (3 - 2 * k);
      // Carried like a javelin beside the forearm, nose toward the enemy
      _qq.copy(h.quat[0]).slerp(_q.identity(), 0.55); _a.set(s * 1.05, 0.42, -0.95).applyQuaternion(_qq).add(a.wrist).add(EYE);
      _q.setFromEuler(_e.set(0.12, s * 0.14, 0)).premultiply(_qq);
      this.cars.setCenter(c, _a); const target = _b.copy(c.pos).clone();
      c.pos.lerpVectors(a.from, target, kk); c.pos.y += Math.sin(k * Math.PI) * 0.8; c.quat.slerpQuaternions(a.fromQ, _q, kk);
      c.glow = damp(c.glow, k < 1 ? 1 : 0.12, 8, g);
      const p = this.cars.center(c, _a);
      if (k < 1) { this.tractors[i].k.value = 1; this.tractors[i].set(a.palm, p, 0.09); if (Math.random() < 0.5) this.fx.spark(p, 1, { color: [0.4, 0.8, 1], speed: 3 }); if (Math.random() < 0.3) this.fx.crackle(p, 1.3, 1); } else this.tractors[i].hide();
      // Swinging a held car into the enemy also counts
      if (a.grabT > 0.7 && -h.velocity.z > 0.9) { const nose = _b.set(0, 0.7, -2).applyQuaternion(c.quat).add(c.pos), z = this.enemy.hitTest(nose, 0.6); if (z) { a.car = null; this.carHit(c, nose.clone(), z); } }
    });
  }

  updateBeam(g) {
    this.beamT -= g; const from = _a.addVectors(this.arm[0].palm, this.arm[1].palm).multiplyScalar(0.5).clone(), e = this.enemy, to = e.visible ? e.world.chest.clone() : V(0, 4, -30);
    this.beam.k.value = Math.min(1, this.beamT * 3, (2.3 - this.beamT) * 6); this.beam.set(from, to, 0.34 + Math.sin(U.time.value * 60) * 0.05);
    this.alarm = Math.max(this.alarm, 0.05);
    if ((this.beamTick -= g) <= 0) { this.beamTick = 0.16; if (e.visible && e.alive) { this.hurtEnemy(3.2, to, 0.5, 'torso'); this.overdrive = 0; } this.fx.spark(to, 16, { speed: 11, color: [1, 0.75, 0.3] }); this.fx.star(to, 3, [1, 0.5, 0.14], 0.2); this.fx.fireball(to, 2, { size: 1.5, heat: 1.1, life: 0.6, speed: 4 }); this.fx.embers(to, 5, { speed: 4 }); if (e.visible) { this.fx.crackle(to, 1.4, 2, { color: [1, 0.6, 0.2] }); this.fx.burn(e.pos, 3.2, 0.8, 10); } }
    if (this.beamT <= 0) this.beam.hide();
  }

  /** Things that keep glowing: held energy lights its surroundings, damaged machines smoke, spark and crackle. */
  updateGlow(g) {
    const e = this.enemy, P = U.fxPos[1].value, C = U.fxCol[1].value; let power = 0, col = [0.25, 0.65, 1];
    const use = (p, k, c) => { if (k > power) { power = k; col = c; P.copy(p); } };
    this.palmOrbs.forEach((o, i) => { if (o.mesh.visible) use(this.arm[i].palm, o.k.value * 1.5, [0.25, 0.65, 1]); }); for (const s of this.shots) if (s.live) use(s.pos, 3, [0.25, 0.65, 1]);
    if (this.enemyOrb.live) use(this.enemyOrb.pos, 4, this.enemyOrb.deflected ? [0.25, 0.65, 1] : [1, 0.3, 0.08]);
    if (this.beamT > 0 && e.visible) use(_a.copy(e.world.chest).setZ(e.world.chest.z + 1.6), 6 + Math.random() * 2, [1, 0.5, 0.15]);
    const v = this.vortices[2], charging = e.visible && e.state === 'windup' && e.attack === 'orb'; v.mesh.visible = charging;
    if (charging) { _b.addVectors(e.world.hand[0], e.world.hand[1]).multiplyScalar(0.5); v.mesh.position.copy(_b); v.mesh.scale.setScalar(1.5); v.k.value = 1; use(_b, 3, [1, 0.3, 0.08]); if (Math.random() < g * 20) this.fx.arc(e.world.hand[Math.random() < 0.5 ? 0 : 1], _b, { color: [1, 0.35, 0.1], width: 0.07 }); }
    C.lerp(_a.set(...col).multiplyScalar(power), 1 - Math.exp(-g * 22));
    if (!e.visible || g <= 0) return;
    const hurt = 1 - e.hp / e.hpMax, W = e.world, at = () => _a.copy([W.chest, W.head, W.elbow[0], W.elbow[1], W.belly][(Math.random() * 5) | 0]);
    e.shock = Math.max(0, (e.shock || 0) - g);
    if ((e.shock > 0 || e.stunned) && Math.random() < g * 22) this.fx.crackle(at(), 0.75, 1, { color: e.shock > 0 ? [0.35, 0.8, 1] : [1, 0.75, 0.35] });
    if (hurt > 0.45 && Math.random() < g * (hurt - 0.3) * 7) this.fx.puff(at(), 1, { size: 0.8, speed: 0.6, life: 1.8, color: [0.07, 0.07, 0.075] });
    if (hurt > 0.65 && Math.random() < g * 2.2) { const p = at().clone(); this.fx.spark(p, 10, { speed: 5 }); this.fx.crackle(p, 0.5, 1); this.fx.flashLight(p, [1, 0.65, 0.3], 2.4, 0.12); if (Math.random() < 0.4) this.fx.fireball(p, 1, { size: 0.6, heat: 0.9, life: 0.7, speed: 0.4 }); }
  }

  // ------------------------------------------------------------------ presentation
  selfFromPilot() {
    const P = this.selfPose, l = this.input.lean; P.jaw = 0;
    P.pelvis.set(l.x * 1.2, 2.72 + Math.min(0, l.y) * 2.4, 0); P.torsoRot.set(-0.06, clamp((this.arm[0].wrist.z - this.arm[1].wrist.z) * -0.16, -0.45, 0.45), -l.x * 0.9, 'YXZ'); P.headRot.setFromQuaternion(this.input.head.quat, 'YXZ');
    this.arm.forEach((a, i) => { P.hands[i].copy(a.wrist); P.hands[i].y += 4.55; P.hands[i].z = P.hands[i].z * 0.85 + 0.4; P.handDir[i].copy(this.input.hands[i].fingers); });
    P.feet[0].pos.set(-0.78, 0, 0); P.feet[1].pos.set(0.78, 0, 0);
  }
  updateMini() {
    this.selfFromPilot(); const P = this.selfPose;
    this.selfPoser.solve(P); this.selfPoser.write(this.selfSkeleton, _m.makeRotationY(this.controls.globe.yaw).scale(_a.setScalar(0.021)).setPosition(...this.cockpit.spec.globe));
  }

  /** The full-size robot: parked under the gantry before the fight, or copying the pilot in fight cinematics. */
  updateHero(dt) {
    const t = U.time.value, P = this.selfPose, parked = this.state === 'attract' || this.state === 'launch';
    if (parked) {
      this.wake = damp(this.wake, this.wakeTo, 3.2, dt); const w = this.wake, L = THREE.MathUtils.lerp, A = this.heroAt;
      if (this.wakeGlow) { this.heroGlow.value = this.heroGlow.value < 0.85 && Math.random() < 0.35 ? Math.random() * 0.6 : damp(this.heroGlow.value, 1.25, 4, dt); if (this.heroGlow.value > 1.2) this.wakeGlow = false; }
      P.pelvis.set(Math.sin(t * 0.7) * 0.05 * w, L(2.42, 2.68, w) + Math.sin(t * 1.4) * 0.035 * w, 0); P.torsoRot.set(L(-0.42, -0.05, w), Math.sin(t * 0.5) * 0.14 * w, 0, 'YXZ'); P.headRot.set(L(-0.75, -0.02, w), Math.sin(t * 0.37) * 0.35 * w, 0, 'YXZ');
      const rest = [V(-1.35, 2.1, -0.75), V(1.35, 2.1, -0.75)], up = [V(-0.95, 3.75 + Math.sin(t * 1.4) * 0.05, -1.25), V(0.7, 4.15 + Math.sin(t * 1.4 + 1) * 0.05, -1.35)]; for (let i = 0; i < 2; i++) P.hands[i].lerpVectors(rest[i], up[i], w);
      P.handDir[0].set(0.25, L(-1, 0.3, w), -1).normalize(); P.handDir[1].set(-0.25, L(-1, 0.75, w), -0.8).normalize(); P.feet[0].pos.set(-0.85, 0, -0.35); P.feet[1].pos.set(0.85, 0, 0.3);
      this.heroRoot.makeRotationY(A.yaw).setPosition(A.x, 0, A.z);
      if (this.hangar.group.visible) { this.hangar.place(A.x, A.z, A.yaw); this.hangar.update(dt, this.working, this.fx, (p) => { if (this.state === 'launch' && Math.random() < 0.12) this.audio.play('zap', { gain: 0.12, rate: 1.7, pos: this.rel(p) }); }); }
    } else {
      this.selfFromPilot(); this.heroRoot.identity();
      if (this.state === 'won') { const k = clamp((this.t - 0.3) / 0.7, 0, 1), e = k * k * (3 - 2 * k); P.hands[1].lerp(_a.set(1.15, 6.7, -0.5), e); P.handDir[1].lerp(_b.set(0.05, 1, -0.1), e).normalize(); P.torsoRot.y += 0.12 * e; P.headRot.x += 0.16 * e; } // fist to the sky
    }
    this.selfPoser.solve(P); this.selfPoser.write(this.selfSkeleton, this.heroRoot);
    this.heroArms.forEach((a, i) => { // the modelled arms take over from the hologram's simple ones
      const B = this.selfSkeleton.bones; B[BONE.UARM[i]].matrixWorld.copy(GONE); B[BONE.FARM[i]].matrixWorld.copy(GONE);
      _q.setFromUnitVectors(FWD, _a.copy(P.handDir[i]).normalize()); const J = this.selfPoser.joints, hand = _b.copy(P.hands[i]).addScaledVector(_a, -0.12);
      for (const x of [a.real, a.far]) x.update(J.shoulder[i], hand, _q); for (const x of [a.pivot, a.under]) { x.matrix.copy(this.heroRoot); x.matrixWorldNeedsUpdate = true; }
    });
  }

  updateAttract() {
    const t = U.time.value, A = this.heroAt, cam = this.camera, wide = cam.aspect > 1.15, still = this.cinema.still, shot = still ? 0 : Math.floor(this.t / 11) % 3, k = still ? 0.4 : (this.t % 11) / 11;
    // Three slow angles, cut together. The robot stays right of the text on wide screens and above it on tall ones.
    const H = _b.copy(this.selfPoser.joints.head).applyMatrix4(this.heroRoot);
    if (shot === 0) { const a = -0.28 + k * 0.5, R = wide ? 9.2 : 12; cam.position.set(A.x + Math.sin(a) * R, 1.5 + k * 0.5, A.z + Math.cos(a) * R); cam.lookAt(A.x, wide ? 4.1 : 3.0, A.z); }
    else if (shot === 1) { cam.position.set(H.x + 1.7 - k * 0.5, H.y - 0.5 + k * 0.25, H.z + (wide ? 3.7 : 5) - k * 0.5); cam.lookAt(H.x, H.y - (wide ? 0.1 : 1), H.z); }
    else { cam.position.set(A.x - 1.5 + k * 1.3, 0.75, A.z + 5.4); cam.lookAt(A.x, wide ? 4.6 : 3.4, A.z); }
    if (wide) cam.rotateY(0.3); cam.rotateZ(Math.sin(t * 0.23) * 0.006);
  }

  updateBlobs() {
    const w = this.world, e = this.enemy, parked = this.state === 'attract' || this.state === 'launch';
    if (e.visible) { e.feet.forEach((f, i) => w.setBlob(i, f.x, f.z, 1.5, 2, 0)); w.setBlob(2, e.pos.x, e.pos.z, 4.4, 3.8, 0); }
    else if (parked) { w.setBlob(0, -0.8, -9, 1.6, 2.2, 0); w.setBlob(1, 0.8, -9, 1.6, 2.2, 0); w.setBlob(2, 0, -9, 4.6, 4, 0); } else for (let i = 0; i < 3; i++) w.setBlob(i, 0, -500, 0.01, 0.01);
    this.cars.cars.forEach((c, i) => { const k = c.scale * clamp(1 - c.pos.y / 7, 0, 1); _a.set(0, 0, -1).applyQuaternion(c.quat); w.setBlob(3 + i, c.pos.x, c.pos.z, 2.9 * k + 0.001, 5.7 * k + 0.001, Math.atan2(-_a.x, -_a.z)); });
    w.setBlob(12, 0, 0, parked ? 0.01 : 6, parked ? 0.01 : 5); w.flushBlobs();
  }

  updateHud(dt) {
    const k = this.cockpit, e = this.enemy, inp = this.input;
    this.alarm = Math.max(0, this.alarm - dt * 2.2); this.shake = Math.max(0, this.shake - dt * 3);
    const low = this.hp < 30 && this.state === 'fight' ? 0.16 + Math.sin(this.t * 7) * 0.1 : 0;
    k.alarm.value = Math.max(this.alarm, low); if (!this.cinema.active) this.boot += dt; const bt = this.boot, start = bt < 0.4 ? 0 : bt < 1.1 ? (Math.sin(bt * 47) + Math.sin(bt * 71) > 0.2 ? 0.75 : 0.08) : 1;
    k.power.value = bt < 1.1 ? start : damp(k.power.value, this.state === 'lost' ? 0.12 : 1, 5, dt); k.screens.value = clamp((bt - 0.75) / 0.8, 0, 1) * (this.state === 'lost' ? 0.8 : 1);
    k.shaker.position.set((Math.random() - 0.5) * 0.012, (Math.random() - 0.5) * 0.012, 0).multiplyScalar(this.shake); // the cab rattles, the view never does
    k.uHull.value = damp(k.uHull.value, this.hp / PLAYER_MAX_HP, 8, dt); k.uEnergy.value = damp(k.uEnergy.value, this.energy / ENERGY_MAX, 8, dt); k.uOver.value = damp(k.uOver.value, this.overdrive / OVERDRIVE_MAX, 8, dt);
    k.uShield.value = damp(k.uShield.value, this.guard ? 1 : 0, 16, dt); k.shield.visible = k.uShield.value > 0.02; k.uShieldHit.value = Math.max(0, k.uShieldHit.value - dt * 3.4); if (k.uShieldHit.value === 0) k.uParry.value = 0;

    this.updateScreens(dt);

    const fight = ['fight', 'ko', 'lost'].includes(this.state) || (this.state === 'intro' && e.state !== 'enter');
    this.enemyName.show(fight); this.enemyBar.mesh.visible = fight; this.enemyBar.set(e.hp / e.hpMax, dt);
    this.enemyName.set(e.o.name, (c, w, h) => {
      const put = (t, x, y, col) => { c.strokeStyle = 'rgba(4,7,10,.88)'; c.lineJoin = 'round'; c.lineWidth = 12; c.strokeText(t, x, y); c.fillStyle = col; c.fillText(t, x, y); };
      c.textAlign = 'left'; c.font = `${h * 0.72}px ${FONT_TITLE}`; put(e.o.name, 10, h * 0.54, '#fff'); c.textAlign = 'right'; c.font = `700 ${h * 0.44}px ${FONT}`; put(e.o.tagline, w - 10, h * 0.6, '#ffc9a6');
    });

    if ((this.msgT -= dt) <= 0) this.msg.show(false);
    if (this.lostT > 0.9 && !this.cinema.active && (this.state !== 'guide' || this.guide.i > 0 || this.lostT > 2)) this.say(inp.mode === 'xr' && !inp.handSourceSeen && !inp.controllersInUse ? 'SHOW YOUR HANDS' : 'HANDS OUT OF VIEW', inp.handSourceSeen ? 'Hold them in front of the headset' : 'Put the controllers down and turn on hand tracking', 0.3, '#ff9a3a');

    // Combo
    const cb = this.combo >= 2 && this.canFight(); this.comboPanel.show(cb);
    if (cb) this.comboPanel.set('c' + this.combo, (c, w, h) => { c.fillStyle = '#ffb01c'; c.shadowColor = '#000'; c.shadowBlur = 12; c.font = `${h * 0.68}px ${FONT_TITLE}`; c.fillText(`${this.combo}`, w * 0.34, h * 0.52); c.fillStyle = '#fff'; c.font = `700 ${h * 0.27}px ${FONT}`; c.fillText('HITS', w * 0.74, h * 0.58); });

    // What the hand tracker sees, live
    inp.hands.forEach((h, i) => {
      const s = !h.tracked ? 'NO HAND' : this.guard ? 'GUARD' : this.arm[i].car ? 'HOLDING' : h.fist ? 'FIST' : h.palmForward ? (h.charge >= 1 ? 'PUSH!' : 'CHARGING') : this.arm[i].aimCar ? 'GRAB?' : h.pointing ? 'POINT' : h.open ? 'OPEN' : 'RELAXED';
      const col = !h.tracked ? '#ff5a3a' : s === 'RELAXED' ? '#8fa3b0' : '#5fe0ff';
      this.chips[i].set(s, (c, w, hh) => { plate(c, 3, 3, w - 6, hh - 6, { fill: 'rgba(5,10,14,.9)', stroke: col, cut: 14, lw: 3 }); c.fillStyle = col; fitText(c, `${i ? 'R' : 'L'}  ${s}`, FONT, hh * 0.62, w * 0.86, '700'); c.fillText(`${i ? 'R' : 'L'}  ${s}`, w / 2, hh * 0.55); });
    });

    // Threat ring
    const th = this.threat;
    if (th && !this.paused) {
      th.t += dt * this.timeScale; const p = clamp(th.t / th.dur, 0, 1); this.ring.mesh.visible = true; this.ring.mesh.position.set(th.x, th.y, -1.3); this.ring.progress.value = p; this.ring.alpha.value = Math.min(1, th.t * 7); this.ringLabel.mesh.position.set(th.x, th.y - 0.19, -1.29); this.ringLabel.show(true);
      this.ring.col.value.set(p > 0.72 ? 0xff2008 : 0xff8a1a); if (th.t > th.dur + 0.25) this.threat = null;
    } else { this.ring.mesh.visible = false; this.ringLabel.show(false); }

    // Guide
    const G = this.guide, gp = G.active; this.guidePanel.show(gp); this.guideBar.mesh.visible = gp;
    if (gp) {
      const s = G.step, count = s.count ? s.count(this) : '', done = G.finished > 0, body = s.text;
      this.guideBar.set(G.progress, 9); this.guideBar.col.value.set(done ? 0x35ff8a : 0x26d9ff);
      this.guidePanel.set([s.id, count, done, this.input.mode].join('|'), (c, w, h) => {
        plate(c, 4, 4, w - 8, h - 8, { stroke: done ? '#35ff8a' : '#5fd0ff', cut: 30, lw: 4 });
        c.textAlign = 'left'; c.fillStyle = done ? '#35ff8a' : '#ffb01c'; fitText(c, done ? 'GOT IT' : s.title, FONT_TITLE, 60, w * 0.7); c.fillText(done ? 'GOT IT' : s.title, 42, 52);
        c.textAlign = 'right'; c.fillStyle = '#8fa3b0'; c.font = `500 34px ${FONT}`; c.fillText(`${G.i + 1} of ${STEPS.length}`, w - 42, 52);
        c.textAlign = 'left'; c.fillStyle = '#eef4f7'; c.font = `500 41px ${FONT}`; wrapText(c, body, w - 84).slice(0, 4).forEach((l, i) => c.fillText(l, 42, 112 + i * 45));
        c.fillStyle = '#5fe0ff'; c.font = `700 36px ${FONT}`; c.fillText(this.input.mode === 'desktop' ? `${s.key}${count ? '      ' + count : ''}` : count, 42, h - 38);
      });
    }
    [G.demoL, G.demoR].forEach((d, i) => {
      const gh = this.ghosts[i]; gh.mesh.visible = gp && d.on && this.state === 'guide';
      if (gh.mesh.visible) { const J = this.ghostJoints[i]; poseHand(J, i ? 'right' : 'left', d.pos, d.quat, d.pose); gh.update(J, d.pos); }
    });

    // Buttons
    const tips = inp.hands.map((h) => (h.tracked && !h.fist && inp.mode === 'xr' ? h.pos[9] : null)), poke = inp.hands.map((h, i) => (tips[i] && h.pointing ? tips[i] : null));
    this.buttons.forEach((b, i) => b.update(i < 2 ? tips : poke, dt));
    for (const p of this.panels) p.update(dt);
  }

  /** Radar, target analysis and system bars. They show the real state of the fight, nothing is faked. */
  updateScreens(dt) {
    const k = this.cockpit, e = this.enemy, on = e.visible, th = this.threat;
    k.put(0, on ? e.pos.x : 0, on ? e.pos.z : 99, 1); this.cars.cars.forEach((c, i) => { if (i < 9) k.put(i + 1, c.pos.x, c.scale > 0.5 ? c.pos.z : 99, 0); });
    k.uThreat.value = damp(k.uThreat.value, this.alarm > 0.1 || this.hp < 30 ? 1 : 0, 8, dt); k.uLoad.value = damp(k.uLoad.value, this.beamT > 0 ? 1 : 0.25 + this.input.hands.reduce((a, h) => a + h.charge * 0.3, 0), 6, dt);
    k.uTarget.value = damp(k.uTarget.value, on ? e.hp / e.hpMax : 0, 8, dt); k.uWind.value = damp(k.uWind.value, th ? clamp(th.t / th.dur, 0.15, 1) : 0, 10, dt); k.uCrack.value = clamp((70 - this.hp) / 70, 0, 1) * 0.98;
    const S = k.sys.array, v = [clamp(this.arm[0].vel.length() / 9, 0.06, 1), clamp(this.arm[1].vel.length() / 9, 0.06, 1), this.energy / ENERGY_MAX, this.guard ? 1 : 0.12, this.overdrive / OVERDRIVE_MAX, this.input.hands.filter((h) => h.tracked).length / 2];
    for (let i = 0; i < 6; i++) S[i] = damp(S[i], v[i], 9, dt);
    k.status(...(this.state === 'lost' ? ['OFFLINE', '#ff4a2a'] : this.beamT > 0 ? ['OVERDRIVE', '#ffd34d'] : this.hp < 30 ? ['CRITICAL', '#ff4a2a'] : this.guard ? ['GUARD UP', '#5fe0ff'] : this.state === 'fight' ? ['COMBAT', '#ffb01c'] : this.state === 'guide' ? ['TRAINING', '#5fe0ff'] : this.state === 'boot' ? ['STARTING', '#ffb01c'] : ['READY', '#5fe0ff']), `Power ${this.mode.label.toLowerCase()}${this.ventWait > 0 ? `   Vent ${Math.ceil(this.ventWait)} s` : ''}`);
    const note = { enter: ['CLOSING', '#ffb01c'], taunt: ['CLOSING', '#ffb01c'], windup: ['ATTACK', '#ff4a2a'], strike: ['ATTACK', '#ff4a2a'], block: ['BLOCKING', '#8fe3ff'], stunned: ['STUNNED', '#5fff9a'], ko: ['DOWN', '#8fa3b0'] }[e.state] || ['TRACKING', '#cfe6f2'];
    on ? k.target(e.o.name, ...note) : k.target('NO CONTACT', '', '#8fa3b0'); k.update(dt, this.boot > 0.8 ? 1 : 0);
  }

  /** Desktop shortcut for the cockpit buttons. */
  pressButton(i) { const b = this.buttons[i]; if (b?.enabled && b.cooldown === 0) { b.cooldown = 0.5; b.onPress?.(); return true; } return false; }
}
