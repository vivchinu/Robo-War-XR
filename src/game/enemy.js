// The opponent: procedural animation, attack timing, hit reactions and collision volumes.
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { buildMech, buildSiegeHeadGeometry, createRigidMesh, createRigidSkeleton, MechPoser, createPose, rigFromModel, BONES } from '../gfx/mech.js';
import { createUber } from '../gfx/materials.js';
import { EYE_HEIGHT } from './mapping.js';
import { GATE } from '../gfx/world.js';
import { ATTACKS, OPPONENTS, pickWeighted } from './combat.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const damp = THREE.MathUtils.damp, clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const ease = (t) => t * t * (3 - 2 * t), easeIn = (t) => t * t * t;
export const MELEE = 4.5, FAR = 8.6;
const STRIKE = { jabL: 0.17, jabR: 0.17, hookL: 0.24, hookR: 0.24, slam: 0.22, orb: 0.16 };

/** How each body fights. Hand targets are for the right side, in the robot's own frame (metres, forward = -Z). */
const HUMANOID = {
  melee: MELEE, gap: 1.65, lunge: 1, walk: 8.2, stride: 1, chestR: 0.98, bellyR: 0.7, headR: 0.5, bellyUp: 0.55, push: [0.85, 0.4, 0.6],
  idle: [0.72, 3.95, -1.12], idleDir: [-0.25, 0.75, -0.7], run: [1.15, 3.1, -0.4], runDir: [0, -0.2, -1], swing: 0.7, taunt: [2.0, 3.5, -0.4], tauntDir: [0.3, -0.1, -1],
  jab: [1.3, 3.75, 0.55], hook: [2.05, 4.0, 0.15], sweep: 2.3, slam: [0.42, 6.15, 0.1], slamDir: 0.6, charge: [0.42, 3.85, -0.75], release: [0.3, 4.0, -2.1],
  block: [0.27, 4.95, -1.08], blockDir: [-0.2, 1, -0.05], dizzy: [1.1, 2.75, -0.5], fall: [1.2, 1.0, -0.7], fallY: 3, koCrouch: 1.15, koPitch: -0.75, roarCrouch: 0.22, pitch: -0.08,
};
const SIEGE = { // MARK 5: walks on its knuckles, reaches much further, keeps its hull back
  stand: 0.4, cowl: [0, 0.55, -0.5, 0.9], // taller than its bind pose; the upper hull counts as body, so chest-high punches land
  melee: 5.0, gap: 2.2, lunge: 0.7, walk: 6.6, stride: 1.35, chestR: 1.15, bellyR: 0.8, headR: 0.62, bellyUp: -0.4, push: [0.95, 0.5, 0.6],
  idle: [2.15, 2.1, -1.75], idleDir: [-0.1, -0.5, -1], run: [2.0, 1.7, -1.3], runDir: [0, -0.8, -0.8], swing: 1.5, taunt: [2.9, 5.6, -0.6], tauntDir: [-0.25, 0.8, -0.5],
  jab: [2.2, 3.7, -0.4], hook: [3.6, 3.7, -0.6], sweep: 4.0, slam: [1.0, 7.3, -0.5], slamDir: 0.9, charge: [1.5, 3.5, -1.9], release: [0.95, 3.7, -3.0],
  block: [0.72, 3.35, -2.0], blockDir: [-0.35, 0.95, -0.35], dizzy: [2.0, 1.5, -1.3], fall: [2.2, 0.75, -1.9], fallY: 2.4, koCrouch: 1.9, koPitch: -0.3, roarCrouch: -0.25, pitch: -0.04,
};
const _a = V(), _b = V(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion();

export class Enemy {
  constructor(parent, detail, events, assets) {
    this.events = events; // { impact, orb, step, ko, telegraph, arrived, roar }
    this.uFlash = uniform(new THREE.Vector3()); this.uHeat = uniform(0); this.uGlow = uniform(1);
    const opt = { flash: this.uFlash, heat: this.uHeat, glow: this.uGlow };
    this.mat = createUber(detail, opt); this.matMirror = createUber(detail, { ...opt, mirror: true });
    this.skeleton = createRigidSkeleton(BONES);
    this.pose = createPose();
    this.root = new THREE.Matrix4(); this.group = new THREE.Group(); parent.add(this.group);
    const standard = new MechPoser();
    const rigged = (geos, mats, scaleY = 1) => geos.map((g, i) => { const m = createRigidMesh(g, mats[i], this.skeleton); m.visible = false; if (scaleY < 0) { m.scale.y = -1; m.renderOrder = -20; } this.group.add(m); return m; });
    this.models = OPPONENTS.map((o) => {
      if (o.id === 'mark5') {
        const M = assets.mark5, head = buildSiegeHeadGeometry(), maps = M.maps, far = { glow: maps.glow, glowPower: maps.glowPower };
        return { real: rigged([M.lods[0], head], [createUber(detail, { ...opt, maps }), this.mat]), mir: rigged([M.lods[1], head], [createUber(detail, { ...opt, maps: far, mirror: true }), this.matMirror], -1), poser: new MechPoser(rigFromModel(M.meta)), style: SIEGE };
      }
      const g = buildMech(o.id);
      return { real: rigged([g], [this.mat]), mir: rigged([g], [this.matMirror], -1), poser: standard, style: HUMANOID };
    });
    this.world = { head: V(), chest: V(), belly: V(), cowl: V(), hand: [V(), V()], elbow: [V(), V()] };
    this.pos = V(0, 0, GATE.z); this.vel = V(); this.yaw = Math.PI;
    this.feet = [V(), V()]; this.step = null; this.stepSide = 0;
    this.spring = { pitch: 0, yaw: 0, roll: 0, vp: 0, vy: 0, vr: 0, head: 0, vh: 0 };
    this.handCur = [V(-0.85, 3.7, -1.1), V(0.85, 3.7, -1.1)]; this.dirCur = [V(0, 0.3, -1), V(0, 0.3, -1)];
    this.tors = { yaw: 0, pitch: 0, lunge: 0, crouch: 0, jaw: 0 };
    this.state = 'hidden'; this.t = 0; this.time = 0;
    this.setOpponent(OPPONENTS[0]);
  }

  setOpponent(o) {
    this.o = o; const m = this.models[OPPONENTS.findIndex((x) => x.id === o.id)]; this.poser = m.poser; this.k = m.style; this.meshes = [...m.real, ...m.mir];
    for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; this.handCur[i].set(this.k.idle[0] * s, this.k.idle[1], this.k.idle[2]); }
    this.hp = this.hpMax = o.hp; this.windupScale = 1; this.passive = false; }
  get melee() { return this.k.melee; }
  get far() { return FAR + this.k.melee - MELEE; }
  get alive() { return this.hp > 0; }
  get blocking() { return this.state === 'block'; }
  get stunned() { return this.state === 'stunned'; }
  get attacking() { return this.state === 'windup' || this.state === 'strike'; }
  get visible() { return this.state !== 'hidden'; }

  to(state) { this.state = state; this.t = 0; }
  hide() { this.to('hidden'); this.apply(); }

  /** Walk out of the gate, or appear in place for training. */
  spawn({ instant = false } = {}) {
    this.pos.set(0, 0, instant ? -this.melee : GATE.z + 1.5); this.vel.set(0, 0, 0); this.yaw = Math.PI;
    Object.assign(this.spring, { pitch: 0, yaw: 0, roll: 0, vp: 0, vy: 0, vr: 0, head: 0, vh: 0 });
    this.wantDist = this.melee; this.wantX = 0; this.roared = false; this.rest = 1.4; this.combo = 0; this.recentHits = 0; this.step = null;
    this.rootMatrix(); this.feet.forEach((f, i) => f.set((i ? 1 : -1) * this.poser.rig.footX, 0, 0).applyMatrix4(this.root));
    this.to(instant ? 'idle' : 'enter');
  }

  rootMatrix() { return this.root.makeRotationY(this.yaw).setPosition(this.pos); }
  toLocal(world, out) { return out.copy(world).applyMatrix4(_m.copy(this.root).invert()); }

  startAttack(kind, windup = this.o.windup) {
    this.attack = kind; this.windup = windup * this.windupScale * (kind === 'slam' ? 1.25 : kind === 'orb' ? 1.15 : 1);
    this.side = kind.endsWith('L') ? 0 : 1; this.windupDamage = 0; this.dealt = false;
    this.to('windup');
    this.events.telegraph(kind, this.windup + STRIKE[kind], this.side);
  }
  startBlock(d = 1.1) { this.blockFor = d; this.to('block'); }
  stun(d = 1.6) { if (!this.alive) return; this.stunFor = d; this.to('stunned'); this.events.telegraph(null); }

  /** World-space test of a sphere against the body. Returns 'head' | 'torso' | 'guard' | null. */
  hitTest(p, r) {
    if (!this.visible || !this.alive || this.state === 'enter') return null;
    const w = this.world;
    if (this.blocking) for (let i = 0; i < 2; i++) if (p.distanceTo(w.hand[i]) < r + 0.5 || p.distanceTo(_a.addVectors(w.hand[i], w.elbow[i]).multiplyScalar(0.5)) < r + 0.45) return 'guard';
    const k = this.k;
    if (p.distanceTo(w.head) < r + k.headR) return 'head';
    if (p.distanceTo(w.chest) < r + k.chestR || p.distanceTo(w.belly) < r + k.bellyR || (k.cowl && p.distanceTo(w.cowl) < r + k.cowl[3])) return 'torso';
    return null;
  }
  /** Moves a sphere centre out of the body so robot fists stop at the armour. */
  pushOut(p, r) {
    if (!this.visible || !this.alive) return p;
    const [a, b, c0] = this.k.push;
    for (const [c, R] of [[this.world.chest, a], [this.world.head, b], [this.world.belly, c0]]) { _a.subVectors(p, c); const d = _a.length(), min = R + r; if (d < min && d > 1e-4) p.addScaledVector(_a, (min - d) / d); }
    return p;
  }

  /** force ~0.3..2. from: world position of the blow. */
  react(from, force, zone) {
    this.toLocal(from, _a); const s = this.spring, side = clamp(_a.x, -1, 1);
    s.vp += force * 2.6; s.vy += -side * force * 3.4; s.vr += -side * force * 2.2; if (zone === 'head') s.vh += force * 7;
    this.pos.z -= force * 0.12; this.uFlash.value.set(0.12, 0.08, 0.04).multiplyScalar(Math.min(1, force));
  }

  damage(amount, from, force, zone) {
    if (!this.alive) return 0;
    this.hp = Math.max(0, this.hp - amount); this.react(from, force, zone); this.recentHits += 1;
    if (this.hp === 0) { this.events.telegraph(null); this.to('ko'); this.events.ko(); return amount; }
    if (this.state === 'windup') { // enough punishment interrupts a wind-up
      this.windupDamage += amount;
      if (this.windupDamage > this.o.poise * (this.attack === 'slam' ? 0.6 : 1)) this.stun(0.8);
    } else if (this.state === 'idle' && !this.passive && (this.rest -= 0.3) && this.recentHits >= 2 && Math.random() < this.o.blockChance) this.startBlock(0.9 + Math.random() * 0.7);
    return amount;
  }

  update(dt, ctx) {
    this.time += dt; this.t += dt;
    if (this.state === 'hidden') { this.apply(); return; }
    this.think(dt, ctx); this.move(dt); this.animate(dt); this.apply();
    this.recentHits = Math.max(0, this.recentHits - dt * 0.9);
    this.uFlash.value.multiplyScalar(Math.exp(-dt * 13));
    this.uHeat.value = damp(this.uHeat.value, this.alive ? clamp(0.75 - this.hp / this.hpMax, 0, 0.75) / 0.75 : 1, 3, dt);
    const g = this.state === 'windup' ? 1.6 + Math.sin(this.time * 30) * 0.6 : this.stunned ? 0.35 + (Math.sin(this.time * 40) > 0 ? 0.4 : 0) : this.state === 'ko' ? Math.max(0, 1 - this.t) : 1;
    this.uGlow.value = damp(this.uGlow.value, g, 14, dt);
  }

  think(dt, ctx) {
    const dist = -this.pos.z;
    switch (this.state) {
      case 'enter':
        this.wantDist = this.melee;
        if (dist < this.melee + 0.3) { this.to('taunt'); this.events.arrived(); }
        break;
      case 'taunt': if (!this.roared && this.t > 0.35) { this.roared = true; this.events.roar?.(this.world.head); } if (this.t > 1.7) { this.rest = 0.8; this.to('idle'); } break;
      case 'idle': {
        if (this.passive) { this.wantX = 0; break; } // the guide sets the distance
        this.wantX = Math.sin(this.time * 0.45) * 0.8;
        this.wantDist = ctx.playerHoldsCar || this.ranged ? this.far : this.melee;
        this.rest -= dt;
        if (this.rest <= 0 && ctx.canAttack) {
          const near = dist < this.melee + 0.55, w = { ...this.o.attacks };
          if (near && !this.ranged) this.startAttack(pickWeighted(w));
          else if (w.orb && dist > this.far - 1.4) { this.startAttack('orb'); this.ranged = Math.random() < 0.4; }
          else if (!w.orb && ctx.playerHoldsCar) this.startBlock(1);
        }
        break;
      }
      case 'windup': if (this.t >= this.windup) this.to('strike'); break;
      case 'strike':
        if (this.t >= STRIKE[this.attack] && !this.dealt) {
          this.dealt = true;
          const res = this.attack === 'orb' ? this.events.orb(_a.addVectors(this.world.hand[0], this.world.hand[1]).multiplyScalar(0.5)) : this.events.impact(this.attack, this.side);
          if (res === 'parry') this.stun(1.9);
          else if (this.state === 'strike') this.to('recover');
        }
        break;
      case 'recover':
        if (this.t > 0.42) {
          this.combo++;
          if (!this.passive && this.combo < this.o.comboMax && this.attack !== 'orb' && Math.random() < 0.62) this.startAttack(pickWeighted(Object.fromEntries(Object.entries(this.o.attacks).filter(([k]) => k !== 'orb' && k !== 'slam'))), this.o.windup * 0.72);
          else { this.combo = 0; this.rest = lerp(this.o.rest[0], this.o.rest[1], Math.random()); this.ranged = !!this.o.attacks.orb && Math.random() < 0.28; this.to('idle'); }
        }
        break;
      case 'block': if (this.t > this.blockFor) { this.rest = Math.min(this.rest, 0.35); this.to('idle'); } break;
      case 'stunned': if (this.t > this.stunFor) { this.rest = 0.7; this.to('idle'); } break;
      case 'ko': break;
    }
  }

  move(dt) {
    const locked = this.attacking || this.state === 'recover' || this.stunned || this.state === 'ko' || this.state === 'taunt';
    const tx = locked ? this.pos.x : this.wantX, tz = locked ? Math.min(this.pos.z, -this.melee + 0.1) : -this.wantDist;
    const speed = this.state === 'enter' ? this.k.walk : 2.7;
    const ax = clamp((tx - this.pos.x) * 2.2, -speed, speed), az = clamp((tz - this.pos.z) * 2.2, -speed, speed);
    this.vel.x = damp(this.vel.x, ax, 6, dt); this.vel.z = damp(this.vel.z, az, 6, dt);
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    const want = Math.atan2(this.pos.x, this.pos.z); // face the player at the origin
    let d = want - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * Math.min(1, dt * 6);
    this.rootMatrix();

    // Feet stay planted and take real steps
    const fx = this.poser.rig.footX;
    if (this.state === 'ko') return;
    if (this.step) {
      const s = this.step; s.t += dt / s.dur;
      const f = this.feet[s.i], k = ease(Math.min(1, s.t));
      _a.set((s.i ? 1 : -1) * fx, 0, 0).applyMatrix4(this.root).addScaledVector(this.vel, s.dur * 0.6);
      f.lerpVectors(s.from, _a, k); f.y = Math.sin(Math.min(1, s.t) * Math.PI) * s.lift;
      if (s.t >= 1) { f.y = 0; this.step = null; this.stepSide = 1 - s.i; this.events.step(f, this.state === 'enter' ? 1 : 0.55); }
    } else {
      let pick = -1, worst = 0.3 * this.k.stride;
      for (let i = 0; i < 2; i++) { const e = _a.set((i ? 1 : -1) * fx, 0, 0).applyMatrix4(this.root).distanceTo(this.feet[i]) * (i === this.stepSide ? 1.25 : 1); if (e > worst) { worst = e; pick = i; } }
      if (pick >= 0) { const v = Math.hypot(this.vel.x, this.vel.z); this.step = { i: pick, t: 0, dur: (v > 4 ? 0.26 : 0.36) * this.k.stride, lift: (v > 4 ? 0.6 : 0.32) * this.k.stride, from: this.feet[pick].clone() }; }
    }
  }

  animate(dt) {
    const T = this.time, P = this.pose, tors = this.tors, st = this.state, K = this.k;
    const hand = [_h0, _h1], dir = [_d0, _d1];
    let yaw = Math.sin(T * 1.7) * 0.05, pitch = K.pitch, lunge = 0, crouch = 0.1 + Math.sin(T * 2.6) * 0.035, rate = 11, headPitch = 0, jaw = 0;
    for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; at(hand[i], K.idle, s); hand[i].y += Math.sin(T * 2.6 + i * 1.3) * 0.06; at(dir[i], K.idleDir, s); }
    const reach = -this.pos.z - K.gap, eyeL = this.toLocal(_a.set(0, EYE_HEIGHT, 0), _b); // the player, in local space
    const f = Math.min(1, this.t / 0.2);

    if (st === 'enter') { const v = Math.hypot(this.vel.x, this.vel.z); const sw = Math.sin(T * 11) * Math.min(1, v / 6); for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; at(hand[i], K.run, s); hand[i].z += s * sw * K.swing; hand[i].y += Math.max(0, -s * sw) * (K.swing - 0.7); at(dir[i], K.runDir, s); } pitch = -0.22; yaw = sw * 0.16; }
    else if (st === 'taunt') { const k = ease(Math.min(1, this.t / 0.45)), shake = Math.sin(T * 34) * 0.05 * k * Math.max(0, 1.4 - this.t); for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; at(_t, K.taunt, s); hand[i].lerp(_t, k); hand[i].x += shake; at(_t, K.tauntDir, s); dir[i].lerp(_t, k); } pitch = 0.16 * k; headPitch = 0.3 * k; yaw = shake; crouch = K.roarCrouch; jaw = k * (this.t < 1.35 ? 0.85 + Math.sin(T * 41) * 0.15 : 0); }
    else if (st === 'windup' || st === 'strike') {
      const w = st === 'windup' ? ease(Math.min(1, this.t / (this.windup * 0.7))) : 1, k = st === 'strike' ? easeIn(Math.min(1, this.t / STRIKE[this.attack])) : 0;
      const i = this.side, s = i ? 1 : -1, h = hand[i]; rate = st === 'strike' ? 60 : 9;
      if (this.attack.startsWith('jab')) {
        h.lerp(at(_t, K.jab, s), w); _t.set(eyeL.x + s * 0.18, eyeL.y - 0.12, -reach); h.lerp(_t, k); dir[i].set(-s * 0.1, 0.05, -1);
        yaw = lerp(-s * 0.55 * w, s * 0.5, k); pitch = lerp(-0.02, -0.3, k); lunge = (0.75 * k - 0.15 * w) * K.lunge; crouch = 0.2;
      } else if (this.attack.startsWith('hook')) {
        h.lerp(at(_t, K.hook, s), w); const u = 1 - k; _t.set(eyeL.x - s * 0.1, eyeL.y - 0.02, -reach);
        h.set(h.x * u * u + 2 * u * k * s * K.sweep + _t.x * k * k, h.y * u + _t.y * k, h.z * u * u + 2 * u * k * -reach * 0.75 + _t.z * k * k); dir[i].set(lerp(s * 0.5, -s * 0.9, k), 0, lerp(-0.6, -0.5, k));
        yaw = lerp(-s * 0.7 * w, s * 0.65, k); lunge = (0.75 * k - 0.1) * K.lunge; pitch = -0.2 * k; crouch = 0.22;
      } else if (this.attack === 'slam') {
        for (let j = 0; j < 2; j++) { const z = j ? 1 : -1; hand[j].lerp(at(_t, K.slam, z), w).lerp(_t.set(eyeL.x + z * 0.3, eyeL.y + 0.05, -reach), k); dir[j].set(0, lerp(K.slamDir, -0.5, k), -1); }
        yaw = 0; pitch = lerp(0.24 * w, -0.5, k); lunge = (0.95 * k - 0.2 * w) * K.lunge; jaw = 0.7 * w; crouch = lerp(-0.05, 0.4, k); headPitch = 0.1;
      } else { for (let j = 0; j < 2; j++) { const z = j ? 1 : -1; hand[j].lerp(at(_t, K.charge, z), w).lerp(at(_t, K.release, z), k); dir[j].set(-z * 0.4, 0.3, -1); } yaw = 0; crouch = 0.25; pitch = lerp(0.05, -0.18, k); }
    } else if (st === 'recover') { rate = 7; }
    else if (st === 'block') { for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; at(hand[i], K.block, s); at(dir[i], K.blockDir, s); } crouch = 0.3; pitch = -0.14; rate = 18; }
    else if (st === 'stunned') { const k = Math.sin(T * 5) * 0.12; for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; at(hand[i], K.dizzy, s); hand[i].y += k * s; dir[i].set(0, -0.8, -0.5); } yaw = Math.sin(T * 3.1) * 0.22; pitch = -0.3; headPitch = -0.45; crouch = 0.42; rate = 7; jaw = 0.35; }
    else if (st === 'ko') { const k = ease(Math.min(1, this.t / 1.5)); for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; at(hand[i], K.fall, s); hand[i].y = lerp(K.fallY, K.fall[1], k); dir[i].set(0, -1, -0.3); } pitch = K.koPitch * k; headPitch = -0.6 * k; crouch = K.koCrouch * k; rate = 8; jaw = 0.6 * k; }

    const s = this.spring, step = Math.min(dt, 1 / 60), n = Math.ceil(dt / step);
    for (let i = 0; i < n; i++) { const h = dt / n; for (const [x, v, k, c] of [['pitch', 'vp', 130, 13], ['yaw', 'vy', 110, 11], ['roll', 'vr', 110, 12], ['head', 'vh', 170, 13]]) { s[v] += (-s[x] * k - s[v] * c) * h; s[x] += s[v] * h; } }
    tors.yaw = damp(tors.yaw, yaw, rate, dt); tors.pitch = damp(tors.pitch, pitch, rate, dt); tors.lunge = damp(tors.lunge, lunge, rate, dt); tors.crouch = damp(tors.crouch, crouch, rate * 0.8, dt); tors.jaw = damp(tors.jaw, Math.max(jaw, Math.min(0.8, Math.abs(s.head) * 1.6)), 22, dt); P.jaw = tors.jaw;

    // Keep the hips between the planted feet
    this.toLocal(_t.addVectors(this.feet[0], this.feet[1]).multiplyScalar(0.5), _a);
    P.pelvis.set(_a.x * 0.45, this.poser.rig.pelvisY + (K.stand || 0) - tors.crouch - Math.min(0.2, Math.hypot(this.vel.x, this.vel.z) * 0.03), _a.z * 0.3 - tors.lunge);
    P.torsoRot.set(tors.pitch + s.pitch, tors.yaw + s.yaw, s.roll, 'YXZ');
    P.headRot.set(tors.pitch * 0.25 + headPitch + s.pitch + s.head, tors.yaw * 0.25 + s.yaw * 1.5, s.roll * 1.4, 'YXZ');
    for (let i = 0; i < 2; i++) {
      const r = 1 - Math.exp(-rate * dt * 1.4);
      this.handCur[i].lerp(hand[i], r); this.dirCur[i].lerp(dir[i], r);
      P.hands[i].copy(this.handCur[i]); P.hands[i].y += s.pitch * 0.4; P.handDir[i].copy(this.dirCur[i]).normalize();
      this.toLocal(this.feet[i], P.feet[i].pos); P.feet[i].yaw = (i ? -1 : 1) * 0.16; P.feet[i].pitch = this.step?.i === i ? Math.sin(this.step.t * Math.PI * 2) * 0.25 : 0;
    }
    this.poser.solve(P); this.poser.write(this.skeleton, this.root);
    const J = this.poser.joints, w = this.world;
    w.head.copy(J.head).applyMatrix4(this.root); w.chest.copy(J.chest).applyMatrix4(this.root); w.belly.copy(P.pelvis).setY(P.pelvis.y + K.bellyUp).applyMatrix4(this.root);
    if (K.cowl) w.cowl.set(K.cowl[0], K.cowl[1], K.cowl[2]).add(J.chest).applyMatrix4(this.root);
    for (let i = 0; i < 2; i++) { w.hand[i].copy(J.hand[i]).applyMatrix4(this.root); w.elbow[i].copy(J.elbow[i]).applyMatrix4(this.root); }
  }

  apply() { this.models.forEach((m, i) => { const on = this.visible && OPPONENTS[i].id === this.o.id; for (const x of m.real) x.visible = on; for (const x of m.mir) x.visible = on; }); }
}
const at = (out, p, s) => out.set(p[0] * s, p[1], p[2]);
const _h0 = V(), _h1 = V(), _d0 = V(), _d1 = V(), _t = V();
