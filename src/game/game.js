// Game flow and combat. Runs identically for VR hands, controllers and desktop input.
import * as THREE from 'three/webgpu';
import { createHologram, createUber, U } from '../gfx/materials.js';
import { createCockpit } from '../gfx/cockpit.js';
import { HandRig } from '../gfx/hands.js';
import { TextPanel, PokeButton, createBar, createThreatRing, fitText, wrapText, plate, FONT, FONT_TITLE } from '../gfx/hud.js';
import { createOrb, createBeam, createFade } from '../gfx/energy.js';
import { buildMech, createRigidMesh, createRigidSkeleton, MechPoser, createPose, BONES } from '../gfx/mech.js';
import { GATE } from '../gfx/world.js';
import { PilotInput, ORIENT } from '../xr/input.js';
import { HandEvents, OneEuroVec3, TUNING, isGuard, isOverdrivePose } from '../xr/gestures.js';
import { createJointSet, poseHand } from '../xr/syntheticHand.js';
import { Enemy, MELEE } from './enemy.js';
import { Guide, STEPS } from './guide.js';
import { EYE_HEIGHT, HAND_SCALE, FIST_RADIUS, ROBOT_REST, pilotToRobot } from './mapping.js';
import { OPPONENTS, ATTACKS, PLAYER_MAX_HP, ENERGY_MAX, OVERDRIVE_MAX, BLAST_COST, punchDamage, resolveIncoming, fightScore } from './combat.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const damp = THREE.MathUtils.damp, clamp = THREE.MathUtils.clamp;
const _a = V(), _b = V(), _c = V(), _q = new THREE.Quaternion(), _qq = new THREE.Quaternion(), _m = new THREE.Matrix4(), _e = new THREE.Euler();
const EYE = V(0, EYE_HEIGHT, 0);
const store = { get: (k) => { try { return localStorage.getItem('robowar.' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('robowar.' + k, v); } catch { /* private mode */ } } };

export class Game {
  constructor({ scene, camera, world, cars, fx, audio, detail }) {
    Object.assign(this, { scene, camera, world, cars, fx, audio });
    this.tuning = TUNING;
    this.cab = new THREE.Group(); this.cab.position.copy(EYE); scene.add(this.cab);
    this.cockpit = createCockpit(detail); this.cab.add(this.cockpit.group);
    this.rig = new THREE.Group(); this.cab.add(this.rig); this.rig.add(camera);
    this.input = new PilotInput(this.rig, camera);
    this.events = [new HandEvents(), new HandEvents()];

    // Hands: pilot gloves, robot hands, guide ghosts
    const gloveMat = createUber(detail, { wet: 0, detailScale: 7 }), robotMat = createUber(detail, { wet: 0.25, detailScale: 1.4 });
    this.gloves = ['left', 'right'].map((s) => new HandRig('glove', s, gloveMat));
    this.robots = ['left', 'right'].map((s) => new HandRig('robot', s, robotMat));
    this.ghostMat = createHologram({ opacity: 0.6, lines: 420 });
    this.ghosts = ['left', 'right'].map((s) => new HandRig('glove', s, this.ghostMat));
    for (const r of [...this.gloves, ...this.robots, ...this.ghosts]) this.cab.add(r.mesh);
    this.ghosts.forEach((g) => { g.mesh.renderOrder = 30; g.mesh.visible = false; });
    this.ghostJoints = [createJointSet(), createJointSet()];
    this.arm = [0, 1].map((i) => ({ wrist: V(ROBOT_REST.x + (i ? 0.8 : -0.8), ROBOT_REST.y, ROBOT_REST.z), prev: V(), vel: V(), fist: V(), fistPrev: V(), palm: V(), filter: new OneEuroVec3(), target: V(), whoosh: 0, car: null, aimCar: null, seekCar: null, dwell: 0, aimFor: 0, contact: false }));
    this.shoulders = [V(-1.85, -1.25, 0.3), V(1.85, -1.25, 0.3)];

    // The player's own robot: full size on the title screen, a live hologram on the console in play
    this.selfSkeleton = createRigidSkeleton(BONES); this.selfPoser = new MechPoser(); this.selfPose = createPose();
    const selfGeo = buildMech('player');
    this.hero = createRigidMesh(selfGeo, createUber(detail), this.selfSkeleton);
    this.heroMirror = createRigidMesh(selfGeo, createUber(detail, { mirror: true }), this.selfSkeleton); this.heroMirror.scale.y = -1; this.heroMirror.renderOrder = -20;
    this.mini = createRigidMesh(selfGeo, createHologram({ opacity: 0.5, lines: 900 }), this.selfSkeleton); this.mini.renderOrder = 28;
    scene.add(this.hero, this.heroMirror); this.cab.add(this.mini);

    this.enemy = new Enemy(scene, detail, {
      telegraph: (k, d, side) => this.onTelegraph(k, d, side), impact: (k, side) => this.onImpact(k, side), orb: (p) => this.onOrb(p),
      step: (p, k) => { this.fx.puff(p, 2, { size: 0.7, speed: 0.9, life: 0.8, color: [0.2, 0.21, 0.22] }); this.audio.play('step', { gain: 0.55 * k, pos: this.rel(p) }); },
      ko: () => this.onKO(), arrived: () => { this.audio.play('horn', { gain: 0.8, vary: 0.02 }); this.say(this.enemy.o.name, this.enemy.o.tagline, 2.2, '#ff7a2a'); this.fx.ring(_a.copy(this.enemy.pos).setY(0.08).clone(), 8, [1, 0.5, 0.2], 0.7, true); },
    });

    // Energy
    this.palmOrbs = [createOrb([0.15, 0.65, 1]), createOrb([0.15, 0.65, 1])];
    this.shots = Array.from({ length: 4 }, () => ({ ...createOrb([0.12, 0.6, 1]), live: false, pos: V(), vel: V(), t: 0 }));
    this.enemyOrb = { ...createOrb([1, 0.25, 0.06]), live: false, pos: V(), vel: V(), t: 0, deflected: false };
    this.beam = createBeam([1, 0.6, 0.12]); this.tractors = [createBeam([0.2, 0.75, 1], { jag: 0.5 }), createBeam([0.2, 0.75, 1], { jag: 0.5 })];
    for (const o of [...this.palmOrbs, ...this.shots, this.enemyOrb, this.beam, ...this.tractors]) scene.add(o.mesh);
    this.fade = createFade(); this.cab.add(this.fade.mesh);

    this.buildHud();
    this.guide = new Guide(this);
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
    this.chips = [-1, 1].map((s) => { const p = new TextPanel(0.17, 0.042, { px: 2000 }); add(p.mesh, s * 0.575, -0.15, -0.63, -0.2, -s * 0.35); return p; });
    this.ring = createThreatRing(); add(this.ring.mesh, 0, 0, -1.3); this.ring.mesh.visible = false;
    this.ringLabel = new TextPanel(0.42, 0.07, { px: 1100 }); add(this.ringLabel.mesh, 0, 0, -1.29);
    const btn = (label, o, x, y, z, rx, ry = 0) => { const b = new PokeButton(label, o); add(b.group, x, y, z, rx, ry); return b; };
    this.btnA = btn('FIGHT', { w: 0.23, h: 0.095 }, -0.135, -0.14, -0.44, -0.3, 0.12);
    this.btnB = btn('HAND GUIDE', { w: 0.23, h: 0.095, accent: '#5fd0ff' }, 0.135, -0.14, -0.44, -0.3, -0.12);
    this.btnC = btn('PAUSE', { w: 0.12, h: 0.045, accent: '#9fb4c2' }, -0.52, -0.355, -0.44, -1.05, 0.25);
    this.btnD = btn('RECENTER', { w: 0.12, h: 0.045, accent: '#9fb4c2' }, 0.52, -0.355, -0.27, -1.05, -0.25);
    this.buttons = [this.btnA, this.btnB, this.btnC, this.btnD];
    this.panels = [this.enemyName, this.msg, this.guidePanel, this.comboPanel, ...this.chips, this.ringLabel];
    for (const p of [this.enemyName, this.msg, this.guidePanel, this.comboPanel, this.ringLabel]) { p.opacity.value = 0; p.show(false); }
    this.enemyBar.mesh.visible = false; this.msgT = 0;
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
  resetStats() { this.stats = { hits: 0, blocks: 0, parries: 0, dodges: 0, carHits: 0, blastHits: 0, overdrives: 0, maxCombo: 0, time: 0 }; }

  enterAttract() {
    this.go('attract'); this.guide.stop(); this.enemy.hide(); this.threat = null; this.cab.visible = false; this.hero.visible = this.heroMirror.visible = true; this.cars.resetAll();
    this.rig.remove(this.camera); this.scene.add(this.camera); this.audio.setMusic(0); this.fade.k.value = 0; this.paused = false; this.timeScale = 1;
    this.clearAction();
  }

  enterPlay() {
    this.cab.visible = true; this.hero.visible = this.heroMirror.visible = false;
    this.rig.add(this.camera); this.camera.position.set(0, 0, 0); this.camera.quaternion.identity();
    this.warm = 4; this.fade.k.value = 1; this.needCalibrate = true;
    this.hp = PLAYER_MAX_HP; this.energy = ENERGY_MAX; this.overdrive = 0;
    store.get('guideDone') ? this.toMenu() : this.startGuide();
  }

  recenter() { this.input.calibrate(); this.audio.play('click', { gain: 0.6 }); }

  toMenu() {
    this.go('menu'); this.guide.stop(); this.enemy.hide(); this.threat = null; this.combo = 0; this.hp = PLAYER_MAX_HP; this.audio.setMusic(0.16); this.clearAction(); this.cars.resetAll();
    this.say('ROBO WAR XR', this.best ? `Best score ${this.best.toLocaleString()}` : 'Three machines stand between you and the gate', 9999, '#ffb01c');
    this.setButtons(['FIGHT', () => { this.level = 0; this.score = 0; this.startFight(); }], ['HAND GUIDE', () => this.startGuide()], null, ['RECENTER', () => this.recenter()]);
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
  }

  pause() {
    if (this.paused || !['fight', 'intro'].includes(this.state)) return;
    this.paused = true; this.say('PAUSED', '', 9999);
    this.setButtons(['RESUME', () => this.resume()], ['QUIT', () => { this.paused = false; this.toMenu(); }], null, ['RECENTER', () => this.recenter()]);
  }
  resume() { this.paused = false; this.say('FIGHT', '', 0.8, '#ffb01c'); this.setButtons(null, null, ['PAUSE', () => this.pause()], ['RECENTER', () => this.recenter()]); }

  onKO() {
    this.slowFor = 1.5; this.audio.play('heavy', { gain: 1, rate: 0.7 }); this.threat = null; this.enemyOrb.live = false; this.enemyOrb.mesh.visible = false;
    if (this.state === 'guide') return;
    this.go('ko'); this.say('KNOCKOUT', '', 2.6, '#ffb01c');
    this.score += fightScore({ hpLeft: this.hp, seconds: this.stats.time, maxCombo: this.stats.maxCombo, parries: this.stats.parries });
  }
  lose() {
    this.go('lost'); this.slowFor = 1.2; this.threat = null; this.enemy.to('taunt'); this.audio.play('explode', { gain: 0.9 }); this.audio.setMusic(0.06); this.saveBest();
    this.say('SYSTEMS DOWN', `${this.enemy.o.name} wins this one`, 9999, '#ff4a2a');
    this.setButtons(['REMATCH', () => { this.score = 0; this.startFight(); }], ['MENU', () => this.toMenu()], null, ['RECENTER', () => this.recenter()]);
  }
  saveBest() { if (this.score > this.best) { this.best = this.score; store.set('best', String(this.score)); return true; } return false; }

  // ------------------------------------------------------------------ helpers
  rel(p) { return _c.copy(p).sub(EYE); }                       // world -> pilot-relative, for audio
  toWorld(p, out) { return out.copy(p).add(this.cab.position); }
  canFight() { return !this.paused && (this.state === 'fight' || this.state === 'intro' || this.state === 'ko' || (this.state === 'guide' && this.guide.i > 0)); }
  /** Ends everything in flight before a new state: beam, blasts, orbs, held cars, warnings. The caller resets the cars. */
  clearAction() {
    this.arm.forEach((a) => { a.car = a.aimCar = a.seekCar = null; a.dwell = 0; }); this.beamT = 0; this.odHold = 0; this.beam.hide(); this.tractors.forEach((t) => t.hide());
    for (const s of [...this.shots, this.enemyOrb]) { s.live = false; s.mesh.visible = false; } this.threat = null; this.slowFor = 0;
  }
  addCombo() { this.combo++; this.comboT = 2; this.stats.maxCombo = Math.max(this.stats.maxCombo, this.combo); this.stats.hits++; }
  hurtEnemy(dmg, at, force, zone) { const d = this.enemy.damage(dmg, at, force, zone); if (d) this.overdrive = Math.min(OVERDRIVE_MAX, this.overdrive + d * 0.6); return d; }

  // ------------------------------------------------------------------ enemy events
  onTelegraph(kind, dur, side) {
    if (!kind) { this.threat = null; return; }
    this.threat = { kind, t: 0, dur, x: kind === 'slam' || kind === 'orb' ? 0 : side === 0 ? 0.17 : -0.17, y: kind === 'slam' ? 0.12 : 0 };
    this.audio.play('alarm', { gain: 0.34, rate: kind === 'slam' ? 0.8 : 1, vary: 0 }); this.audio.play('whoosh', { gain: 0.4, rate: 0.6, pos: this.rel(this.enemy.world.chest) });
    this.ringLabel.set(ATTACKS[kind].label, (c, w, h) => { plate(c, 3, 3, w - 6, h - 6, { fill: 'rgba(20,8,3,.85)', stroke: '#ff7a2a', cut: 14 }); c.fillStyle = '#fff'; fitText(c, ATTACKS[kind].label, FONT, h * 0.62, w * 0.88, '700'); c.fillText(ATTACKS[kind].label, w / 2, h * 0.54); });
  }

  onImpact(kind, side = 0) {
    this.threat = null;
    if (this.state !== 'fight' && this.state !== 'guide') return null;
    const l = this.input.lean, r = resolveIncoming({ attack: kind, baseDamage: this.enemy.o.damage, guard: this.guard, guardAge: this.guardAge, leanX: l.x, duckY: l.y, leanThreshold: TUNING.leanX, duckThreshold: TUNING.duckY });
    const at = _a.set(kind === 'slam' || kind === 'orb' ? 0 : side === 0 ? 0.35 : -0.35, EYE_HEIGHT - 0.05, -1.75).clone();
    if (r.result === 'dodge') { this.stats.dodges++; this.audio.play('whoosh', { gain: 0.9 }); this.say('DODGED', '', 0.7, '#8fe3ff'); this.overdrive = Math.min(OVERDRIVE_MAX, this.overdrive + 5); }
    else if (r.result === 'parry') { this.stats.parries++; this.audio.play('parry', { gain: 0.9 }); this.cockpit.uParry.value = 1; this.cockpit.uShieldHit.value = 1; this.fx.ring(at, 3, [1, 0.85, 0.4], 0.4); this.fx.spark(at, 34, { color: [1, 0.85, 0.4], speed: 9 }); this.say('PARRY', 'Strike now', 1.1, '#ffd34d'); this.overdrive = Math.min(OVERDRIVE_MAX, this.overdrive + 16); }
    else if (r.result === 'block') { this.stats.blocks++; this.audio.play('shield', { gain: 0.9 }); this.audio.play('punch', { gain: 0.45, rate: 0.7 }); this.cockpit.uShieldHit.value = 1; this.cockpit.uParry.value = 0; this.fx.spark(at, 18, { color: [0.4, 0.8, 1], speed: 7 }); this.hurtPlayer(r.damage, 0.25); }
    else { this.audio.play(kind === 'slam' ? 'heavy' : 'punch', { gain: 1, rate: 0.8 }); this.audio.play('clang', { gain: 0.5, rate: 0.7 }); this.fx.glow(at, 1.3, [0.8, 0.36, 0.14], 0.16); this.fx.spark(at, 40, { speed: 8, dir: V(0, 0.2, 0.6) }); this.hurtPlayer(r.damage, 1); }
    return r.result;
  }
  hurtPlayer(d, k) {
    this.alarm = Math.max(this.alarm, k); this.shake = Math.max(this.shake, k); if (k > 0.5) this.combo = 0;
    this.hp = Math.max(0, this.hp - d); if (this.hp === 0 && this.state === 'fight') this.lose();
  }
  onOrb(p) { const o = this.enemyOrb; o.live = true; o.deflected = false; o.t = 0; o.pos.copy(p); o.vel.subVectors(_a.set(0, EYE_HEIGHT - 0.15, -0.9), p).divideScalar(1.05); this.audio.play('blast', { gain: 0.6, rate: 0.6, pos: this.rel(p) }); this.threat = { kind: 'orb', t: 0, dur: 0.95, x: 0, y: 0 }; return null; }

  // ------------------------------------------------------------------ frame
  /** dt: real seconds. The input object has already been updated. */
  update(dt) {
    this.slowFor = Math.max(0, this.slowFor - dt);
    this.timeScale = this.paused ? 0 : damp(this.timeScale || 0.01, this.slowFor > 0 ? 0.28 : 1, 9, dt);
    const g = dt * this.timeScale; U.time.value += g; this.t += dt;
    U.portal.value = damp(U.portal.value, 1, 1.4, dt);
    if (this.state === 'attract') { this.updateAttract(dt); this.cars.update(g); this.fx.update(g); this.updateBlobs(); return; }

    if (this.needCalibrate && (this.input.mode === 'desktop' || this.input.head.pos.lengthSq() > 0.0001)) { this.input.calibrate(); this.needCalibrate = false; }
    this.updateArms(dt, g);
    this.flow(dt);
    if (this.canFight()) this.combat(dt, g); else { this.tractors.forEach((t) => t.hide()); this.palmOrbs.forEach((o) => { o.mesh.visible = false; }); this.guard = false; }
    if (g > 0) { this.guide.update(g); this.enemy.update(g, { canAttack: this.state === 'fight' && this.lostT < 1.2, playerHoldsCar: this.arm.some((a) => a.car) }); this.cars.update(g); this.fx.update(g); this.updateShots(g); }
    this.updateHeld(g);
    this.updateMini();
    this.updateHud(dt);
    this.updateBlobs();
    this.warmup(dt);
  }

  /** First frames in VR: draw every hidden object once behind a black fade, so no shader compiles mid-fight. */
  warmup(dt) {
    if (this.warm > 0) {
      this.warm--;
      if (this.warm > 0) {
        const all = [...this.enemy.models.flatMap((m) => [m.real, m.mir]), ...this.ghosts.map((x) => x.mesh), ...this.palmOrbs.map((x) => x.mesh), ...this.shots.map((x) => x.mesh), this.enemyOrb.mesh, this.beam.mesh, ...this.tractors.map((x) => x.mesh), this.cockpit.shield, this.ring.mesh, this.enemyBar.mesh, this.guideBar.mesh, ...this.panels.map((p) => p.mesh), ...this.buttons.map((b) => b.group)];
        all.forEach((m) => { m.visible = true; }); this.warmed = all;
      } else {
        for (const o of [...this.palmOrbs, ...this.shots, this.enemyOrb, this.beam, ...this.tractors]) o.mesh.visible = false;
        this.ghosts.forEach((x) => { x.mesh.visible = false; }); this.cockpit.shield.visible = this.ring.mesh.visible = false; this.enemy.apply();
      }
    } else this.fade.k.value = Math.max(0, this.fade.k.value - dt * 1.8);
    this.fade.mesh.visible = this.fade.k.value > 0.003; this.fade.mesh.position.copy(this.input.head.pos);
  }

  updateArms(dt) {
    this.input.hands.forEach((h, i) => {
      const a = this.arm[i], s = i ? 1 : -1;
      if (h.tracked) { a.filter.filter(h.wrist, dt, _a); pilotToRobot(_a, a.target); a.idle = 0; }
      else { a.filter.reset(); a.idle = (a.idle || 0) + dt; if (a.idle > 0.4) a.target.lerp(_a.set(s * 0.95, -1.5, -2.0), 1 - Math.exp(-dt * 2)); }
      if (this.beamT > 0) a.target.lerp(_a.set(s * 0.55, -0.35, -3.0), 0.9);
      a.prev.copy(a.wrist);
      a.wrist.lerp(a.target, 1 - Math.exp(-dt * 27)); // a touch of mass, still under two frames of lag
      // Fist centre in world space, stopped by the enemy's armour
      a.fistPrev.copy(a.fist);
      _b.subVectors(h.pos[11], h.pos[0]).multiplyScalar(HAND_SCALE * 0.95);
      a.fist.copy(a.wrist).add(_b).add(EYE);
      _c.copy(a.fist); this.enemy.pushOut(_c, FIST_RADIUS * 0.8); a.wrist.add(_c.sub(a.fist)); // visual only
      a.vel.subVectors(a.wrist, a.prev).divideScalar(Math.max(dt, 1e-3));
      a.palm.copy(h.normal).multiplyScalar(0.3).add(_b.multiplyScalar(0.6)).add(a.wrist).add(EYE);
      this.robots[i].update(h, a.wrist, HAND_SCALE, this.shoulders[i]);
      this.gloves[i].mesh.visible = h.tracked || h.lostFor < 0.25;
      if (h.tracked) this.gloves[i].update(h, h.wrist, 1);
      this.audio.setServo(i, this.paused ? 0 : a.vel.length());
    });
  }

  flow(dt) {
    const e = this.enemy;
    if (this.state === 'intro') { if (e.state === 'idle') { this.go('fight'); this.say('FIGHT', '', 1, '#ffb01c'); } }
    else if (this.state === 'fight') { if (!this.paused) this.stats.time += dt; }
    else if (this.state === 'ko') {
      if (Math.random() < dt * 7) { this.fx.spark(e.world.chest, 8, { speed: 5 }); this.fx.puff(e.world.chest, 1, { size: 1.1 }); }
      if (this.t > 2.6 && e.visible) { this.fx.explosion(e.world.chest.clone(), 1.5, 0x6b7075); this.audio.play('explode', { gain: 1, pos: this.rel(e.pos) }); e.hide(); this.alarm = 0.3; }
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
    const guard = this.beamT <= 0 && !this.arm.some((a) => a.car) && isGuard(left, right, head.pos);
    if (guard) { if (!this.guard && this.guardOff > 0.12) { this.guardAge = 0; this.audio.play('charge', { gain: 0.25, rate: 1.5 }); } this.guard = true; this.guardAge += g; this.guardOff = 0; }
    else { this.guardOff += dt; if (this.guardOff > 0.12) this.guard = false; }

    this.energy = Math.min(ENERGY_MAX, this.energy + g * 5);
    if ((this.comboT -= g) <= 0) this.combo = 0;

    // Overdrive
    const od = this.overdrive >= OVERDRIVE_MAX && this.beamT <= 0 && isOverdrivePose(left, right, head.pos);
    this.odHold = od ? this.odHold + dt : 0;
    if (this.odHold > TUNING.overdriveHold) { this.beamT = 2.3; this.overdrive = 0; this.odHold = 0; this.stats.overdrives++; this.beamTick = 0; this.audio.play('beam', { gain: 0.85, vary: 0 }); this.say('OVERDRIVE', '', 1.2, '#ffd34d'); if (e.visible) e.stun(2.5); }
    if (this.beamT > 0) this.updateBeam(g); else this.beam.hide();

    hands.forEach((h, i) => {
      const a = this.arm[i], ev = this.events[i], r = ev.update(h, head.pos, dt), s = i ? 1 : -1;
      a.whoosh = Math.max(0, a.whoosh - dt);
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
      const o = this.palmOrbs[i], ready = this.energy >= BLAST_COST, ch = ready && this.beamT <= 0 ? h.charge : 0;
      if (ch > 0.05 && !a.car) { o.mesh.visible = true; o.mesh.position.copy(a.palm); o.mesh.scale.setScalar(0.1 + 0.26 * ch); o.k.value = 0.4 + ch * 0.8; if (ch > 0.12 && !a.chargeSnd) { a.chargeSnd = true; this.audio.play('charge', { gain: 0.3 }); } } else { o.mesh.visible = false; if (h.charge < 0.05) a.chargeSnd = false; }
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
    if (blocked) { this.audio.play('clang', { gain: 0.8 }); this.fx.spark(p, 14, { color: [0.8, 0.85, 1], speed: 6 }); this.combo = 0; return; }
    this.addCombo(); this.energy = Math.min(ENERGY_MAX, this.energy + 6);
    const big = speed > 2.4 || zone === 'head';
    this.audio.play(big ? 'heavy' : 'punch', { gain: 0.75 + k * 0.25 }); this.audio.play('clang', { gain: 0.35 * k });
    this.fx.glow(p, 1.3 + 1.7 * k, [1, 0.72, 0.36], 0.16); this.fx.spark(p, Math.round(14 + 26 * k), { speed: 5 + 6 * k, dir: V(0, 0.15, 0.3) });
    if (big) { this.fx.ring(p, 2.8 * k, [1, 0.7, 0.4], 0.32); this.fx.shatter(p, 3, 0x6f757b, null, 0.5); this.slowFor = Math.max(this.slowFor, 0.05); }
  }

  fireBlast(i) {
    const a = this.arm[i], s = this.shots.find((x) => !x.live); if (!s) return;
    this.energy -= BLAST_COST; s.live = true; s.t = 0; s.pos.copy(a.palm);
    const n = this.input.hands[i].normal, d = _a.copy(n).setZ(Math.min(n.z, -0.4)).normalize();
    if (this.enemy.visible) { const to = _b.copy(this.enemy.world.chest).sub(a.palm).normalize(); if (to.dot(d) > 0.55) d.copy(to); }
    s.vel.copy(d).multiplyScalar(27); this.audio.play('blast', { gain: 0.8 }); this.fx.glow(a.palm, 2.2, [0.3, 0.75, 1], 0.18); this.fx.ring(a.palm, 1.8, [0.3, 0.75, 1], 0.3);
  }

  updateShots(g) {
    for (const s of this.shots) {
      if (!s.live) continue;
      s.t += g; s.pos.addScaledVector(s.vel, g); s.mesh.visible = true; s.mesh.position.copy(s.pos); s.mesh.scale.setScalar(0.42);
      if (Math.random() < g * 60) this.fx.spark(s.pos, 1, { color: [0.3, 0.75, 1], speed: 1.5, size: 0.03, life: 0.35 });
      const e = this.enemy, z = e.hitTest(s.pos, 0.45);
      if (z) {
        s.live = false; const wasBlocking = e.blocking; this.hurtEnemy(wasBlocking ? 6 : z === 'head' ? 13 : 11, s.pos, 1, z); if (wasBlocking) { e.stun(1.5); this.say('GUARD BREAK', '', 0.9, '#8fe3ff'); }
        this.stats.blastHits++; this.addCombo(); this.audio.play('punch', { gain: 0.8, rate: 0.8, pos: this.rel(s.pos) }); this.audio.play('zap', { gain: 0.5 }); this.fx.glow(s.pos, 4, [0.35, 0.8, 1], 0.24); this.fx.ring(s.pos, 4, [0.35, 0.8, 1], 0.4); this.fx.spark(s.pos, 34, { color: [0.4, 0.8, 1], speed: 9 });
      } else if (s.t > 2.2 || s.pos.y < 0.1) { s.live = false; this.fx.glow(s.pos, 2.4, [0.3, 0.7, 1], 0.2); }
      if (!s.live) s.mesh.visible = false;
    }
    const o = this.enemyOrb;
    if (o.live) {
      o.t += g; o.pos.addScaledVector(o.vel, g); o.mesh.visible = true; o.mesh.position.copy(o.pos); o.mesh.scale.setScalar(0.5); o.col.value.set(o.deflected ? 0x2aa0ff : 0xff4012);
      if (!o.deflected) {
        this.arm.forEach((a, i) => { if (!o.deflected && this.input.hands[i].fist && !this.guard && a.vel.z < -1.5 && a.fist.distanceTo(o.pos) < 1.15) { o.deflected = true; o.t = 0; o.vel.subVectors(this.enemy.world.chest, o.pos).normalize().multiplyScalar(24); this.threat = null; this.audio.play('parry', { gain: 0.8 }); this.fx.ring(o.pos, 3, [1, 0.8, 0.4], 0.35); this.say('RETURNED', '', 0.8, '#ffd34d'); } });
        if (!o.deflected && o.pos.z > -1.5) { o.live = false; const r = this.onImpact('orb'); if (r === 'hit') this.fx.explosion(o.pos.clone(), 0.5); }
      } else if (this.enemy.hitTest(o.pos, 0.5) || o.t > 2) { if (o.t <= 2) { this.hurtEnemy(15, o.pos, 1.4, 'torso'); this.enemy.stun(1.2); this.addCombo(); this.fx.explosion(o.pos.clone(), 0.7); this.audio.play('explode', { gain: 0.6, pos: this.rel(o.pos) }); } o.live = false; }
      if (!o.live) o.mesh.visible = false;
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
      if (k < 1) { this.tractors[i].k.value = 1; this.tractors[i].set(a.palm, p, 0.09); if (Math.random() < 0.5) this.fx.spark(p, 1, { color: [0.4, 0.8, 1], speed: 3 }); } else this.tractors[i].hide();
      // Swinging a held car into the enemy also counts
      if (a.grabT > 0.7 && -h.velocity.z > 0.9) { const nose = _b.set(0, 0.7, -2).applyQuaternion(c.quat).add(c.pos), z = this.enemy.hitTest(nose, 0.6); if (z) { a.car = null; this.carHit(c, nose.clone(), z); } }
    });
  }

  updateBeam(g) {
    this.beamT -= g; const from = _a.addVectors(this.arm[0].palm, this.arm[1].palm).multiplyScalar(0.5).clone(), e = this.enemy, to = e.visible ? e.world.chest.clone() : V(0, 4, -30);
    this.beam.k.value = Math.min(1, this.beamT * 3, (2.3 - this.beamT) * 6); this.beam.set(from, to, 0.34 + Math.sin(U.time.value * 60) * 0.05);
    this.alarm = Math.max(this.alarm, 0.05);
    if ((this.beamTick -= g) <= 0) { this.beamTick = 0.16; if (e.visible && e.alive) { this.hurtEnemy(3.2, to, 0.5, 'torso'); this.overdrive = 0; } this.fx.spark(to, 10, { speed: 9, color: [1, 0.75, 0.3] }); this.fx.glow(to, 3.4, [1, 0.6, 0.2], 0.2); this.fx.puff(to, 1, { size: 0.9 }); }
    if (this.beamT <= 0) this.beam.hide();
  }

  // ------------------------------------------------------------------ presentation
  updateMini() {
    const P = this.selfPose, l = this.input.lean;
    P.pelvis.set(l.x * 1.2, 2.72 + Math.min(0, l.y) * 2.4, 0); P.torsoRot.set(-0.06, clamp((this.arm[0].wrist.z - this.arm[1].wrist.z) * -0.16, -0.45, 0.45), -l.x * 0.9, 'YXZ'); P.headRot.setFromQuaternion(this.input.head.quat, 'YXZ');
    this.arm.forEach((a, i) => { P.hands[i].copy(a.wrist); P.hands[i].y += 4.55; P.hands[i].z = P.hands[i].z * 0.85 + 0.4; P.handDir[i].copy(this.input.hands[i].fingers); });
    P.feet[0].pos.set(-0.78, 0, 0); P.feet[1].pos.set(0.78, 0, 0);
    this.selfPoser.solve(P); this.selfPoser.write(this.selfSkeleton, _m.makeScale(0.032, 0.032, 0.032).setPosition(0.53, -0.4, -0.47));
  }

  updateAttract(dt) {
    const t = U.time.value, P = this.selfPose;
    P.pelvis.set(Math.sin(t * 0.7) * 0.05, 2.68 + Math.sin(t * 1.4) * 0.035, 0); P.torsoRot.set(-0.05, Math.sin(t * 0.5) * 0.14, 0, 'YXZ'); P.headRot.set(-0.02, Math.sin(t * 0.37) * 0.35, 0, 'YXZ');
    P.hands[0].set(-0.95, 3.75 + Math.sin(t * 1.4) * 0.05, -1.25); P.hands[1].set(0.7, 4.15 + Math.sin(t * 1.4 + 1) * 0.05, -1.35); P.handDir[0].set(0.25, 0.3, -1).normalize(); P.handDir[1].set(-0.25, 0.75, -0.8).normalize();
    P.feet[0].pos.set(-0.85, 0, -0.35); P.feet[1].pos.set(0.85, 0, 0.3);
    this.selfPoser.solve(P); this.selfPoser.write(this.selfSkeleton, _m.makeRotationY(Math.PI - 0.35).setPosition(0, 0, -9));
    const a = Math.sin(t * 0.11) * 0.38, wide = this.camera.aspect > 1.15; const R = wide ? 8.2 : 11.5;
    this.camera.position.set(Math.sin(a) * R + (wide ? -1.2 : 0), 1.7 + Math.sin(t * 0.17) * 0.35, -9 + Math.cos(a) * R);
    this.camera.lookAt(wide ? -2.5 : 0, wide ? 3.35 : 2.4, -9);
  }

  updateBlobs() {
    const w = this.world, e = this.enemy;
    if (e.visible) { e.feet.forEach((f, i) => w.setBlob(i, f.x, f.z, 1.5, 2, 0)); w.setBlob(2, e.pos.x, e.pos.z, 4.4, 3.8, 0); }
    else if (this.state === 'attract') { w.setBlob(0, -0.8, -9, 1.6, 2.2, 0); w.setBlob(1, 0.8, -9, 1.6, 2.2, 0); w.setBlob(2, 0, -9, 4.6, 4, 0); } else for (let i = 0; i < 3; i++) w.setBlob(i, 0, -500, 0.01, 0.01);
    this.cars.cars.forEach((c, i) => { const k = c.scale * clamp(1 - c.pos.y / 7, 0, 1); _a.set(0, 0, -1).applyQuaternion(c.quat); w.setBlob(3 + i, c.pos.x, c.pos.z, 2.9 * k + 0.001, 5.7 * k + 0.001, Math.atan2(-_a.x, -_a.z)); });
    w.setBlob(12, 0, 0, this.state === 'attract' ? 0.01 : 6, this.state === 'attract' ? 0.01 : 5); w.flushBlobs();
  }

  updateHud(dt) {
    const k = this.cockpit, e = this.enemy, inp = this.input;
    this.alarm = Math.max(0, this.alarm - dt * 2.2); this.shake = Math.max(0, this.shake - dt * 3);
    const low = this.hp < 30 && this.state === 'fight' ? 0.16 + Math.sin(this.t * 7) * 0.1 : 0;
    k.alarm.value = Math.max(this.alarm, low); k.power.value = damp(k.power.value, this.state === 'lost' ? 0.12 : 1, 5, dt);
    k.hull.position.set((Math.random() - 0.5) * 0.012, (Math.random() - 0.5) * 0.012, 0).multiplyScalar(this.shake); // the cab rattles, the view never does
    k.uHull.value = damp(k.uHull.value, this.hp / PLAYER_MAX_HP, 8, dt); k.uEnergy.value = damp(k.uEnergy.value, this.energy / ENERGY_MAX, 8, dt); k.uOver.value = damp(k.uOver.value, this.overdrive / OVERDRIVE_MAX, 8, dt);
    k.uShield.value = damp(k.uShield.value, this.guard ? 1 : 0, 16, dt); k.shield.visible = k.uShield.value > 0.02; k.uShieldHit.value = Math.max(0, k.uShieldHit.value - dt * 3.4); if (k.uShieldHit.value === 0) k.uParry.value = 0;

    const fight = ['fight', 'ko', 'lost'].includes(this.state) || (this.state === 'intro' && e.state !== 'enter');
    this.enemyName.show(fight); this.enemyBar.mesh.visible = fight; this.enemyBar.set(e.hp / e.hpMax, dt);
    this.enemyName.set(e.o.name, (c, w, h) => {
      const put = (t, x, y, col) => { c.strokeStyle = 'rgba(4,7,10,.88)'; c.lineJoin = 'round'; c.lineWidth = 12; c.strokeText(t, x, y); c.fillStyle = col; c.fillText(t, x, y); };
      c.textAlign = 'left'; c.font = `${h * 0.72}px ${FONT_TITLE}`; put(e.o.name, 10, h * 0.54, '#fff'); c.textAlign = 'right'; c.font = `700 ${h * 0.44}px ${FONT}`; put(e.o.tagline, w - 10, h * 0.6, '#ffc9a6');
    });

    if ((this.msgT -= dt) <= 0) this.msg.show(false);
    if (this.lostT > 0.9 && (this.state !== 'guide' || this.guide.i > 0 || this.lostT > 2)) this.say(inp.mode === 'xr' && !inp.handSourceSeen && !inp.controllersInUse ? 'SHOW YOUR HANDS' : 'HANDS OUT OF VIEW', inp.handSourceSeen ? 'Hold them in front of the headset' : 'Put the controllers down and turn on hand tracking', 0.3, '#ff9a3a');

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
      if (gh.mesh.visible) { const J = this.ghostJoints[i]; poseHand(J, i ? 'right' : 'left', d.pos, d.quat, d.pose); gh.update(J, d.pos, 1); }
    });

    // Buttons
    const tips = inp.hands.map((h) => (h.tracked && !h.fist && inp.mode === 'xr' ? h.pos[9] : null)), poke = inp.hands.map((h, i) => (tips[i] && h.pointing ? tips[i] : null));
    this.buttons.forEach((b, i) => b.update(i < 2 ? tips : poke, dt));
    for (const p of this.panels) p.update(dt);
  }

  /** Desktop shortcut for the cockpit buttons. */
  pressButton(i) { const b = this.buttons[i]; if (b?.enabled && b.cooldown === 0) { b.cooldown = 0.5; b.onPress?.(); return true; } return false; }
}
