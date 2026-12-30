// Cinematics: short shot lists for the launch, each enemy's entrance and the knockout.
// Flat screen: the camera moves. VR: every shot is one still viewpoint reached through a fade, because moving the view for the player causes sickness.
import * as THREE from 'three/webgpu';
import { TextPanel, FONT, FONT_TITLE, fitText } from '../gfx/hud.js';
import { GATE } from '../gfx/world.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp, ease = (k) => k * k * (3 - 2 * k);
const _a = V(), _b = V(), _p = V();
export const SKIP_AFTER = 0.5, PALM_HOLD = 0.7;

export class Cinema {
  constructor(game) {
    this.g = game; this.active = false; this.viewer = new THREE.Group(); game.scene.add(this.viewer);
    this.title = new TextPanel(1.9, 0.5, { px: 620, order: 60, overlay: true }); this.hint = new TextPanel(0.9, 0.09, { px: 800, order: 60, overlay: true });
    for (const p of [this.title, this.hint]) { p.show(false); p.opacity.value = 0; p.mesh.visible = false; }
    this.still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false; this.cam = { pos: V(), look: V(), fov: 50 }; this.titleT = 0; this.palm = 0;
  }
  get vr() { return this.g.input.mode === 'xr'; }

  /** shots: [{ secs, cam(k, out), vr?: {pos, look}, hero?, start?, at?: [[time, fn]], until? }] */
  play(shots, done) {
    const g = this.g; if (this.active) this.finish();
    this.active = true; this.shots = shots; this.done = done; this.i = -1; this.total = 0; this.palm = 0; this.armed = false; this.fov = g.camera.fov;
    if (this.vr) { this.viewer.add(g.rig); this.viewer.add(g.fade.mesh, this.title.mesh, this.hint.mesh); }
    else { g.scene.add(g.camera); g.camera.add(g.fade.mesh, this.title.mesh, this.hint.mesh); }
    document.body.classList.add('cine'); this.how = ''; this.tellHow();
    this.next();
  }
  /** The skip hint follows whatever the player is holding: nothing, controllers or a mouse. */
  tellHow() {
    const how = !this.vr ? 'Space to skip' : this.g.input.controllersInUse ? 'Hold both triggers to skip' : 'Hold an open palm forward to skip'; if (how === this.how) return; this.how = how;
    this.hint.set(how, (c, w, h) => { c.font = `500 ${h * 0.6}px ${FONT}`; c.lineWidth = 8; c.lineJoin = 'round'; c.strokeStyle = 'rgba(4,7,10,.8)'; c.strokeText(how, w / 2, h / 2); c.fillStyle = '#cfdbe3'; c.fillText(how, w / 2, h / 2); }); this.hint.show(true);
  }
  say(text, sub = '', color = '#fff', secs = 2) {
    this.titleT = secs; this.title.show(true);
    this.title.set(text + '|' + sub + color, (c, w, h) => { c.lineJoin = 'round'; c.strokeStyle = 'rgba(4,7,10,.85)'; fitText(c, text, FONT_TITLE, sub ? 190 : 220, w * 0.94); c.lineWidth = 22; const y = h * (sub ? 0.38 : 0.5); c.strokeText(text, w / 2, y); c.fillStyle = color; c.fillText(text, w / 2, y); if (sub) { fitText(c, sub, FONT, 62, w * 0.9, '700'); c.lineWidth = 14; c.strokeText(sub, w / 2, h * 0.8); c.fillStyle = '#e6eef2'; c.fillText(sub, w / 2, h * 0.8); } });
  }
  next() {
    if (++this.i >= this.shots.length) return this.finish();
    const s = (this.shot = this.shots[this.i]), g = this.g; this.t = 0; this.cue = 0; g.showHero(s.hero !== false); s.start?.();
    s.cam(0, this.cam);
    if (this.vr) { const p = s.vr?.pos || this.cam.pos, l = s.vr?.look || this.cam.look; this.viewer.position.copy(p); this.viewer.rotation.set(0, Math.atan2(-(l.x - p.x), -(l.z - p.z)), 0); this.viewer.updateMatrixWorld(true); g.fade.k.value = 1; }
    else if (this.i === 0) g.fade.k.value = 1;
  }
  skip() { if (this.active && this.total > SKIP_AFTER) { this.shots.forEach((s, i) => { if (i >= this.i) s.skip?.(); }); this.finish(); } }
  finish() {
    if (!this.active) return; const g = this.g, done = this.done; this.active = false; this.done = null;
    g.cab.add(g.rig, g.fade.mesh); g.rig.add(g.camera); g.camera.position.set(0, 0, 0); g.camera.quaternion.identity(); if (!this.vr) { g.camera.fov = this.fov; g.camera.updateProjectionMatrix(); }
    for (const p of [this.title, this.hint]) { p.show(false); p.opacity.value = 0; p.mesh.visible = false; } document.body.classList.remove('cine');
    g.cab.visible = true; g.showHero(false); g.fade.k.value = 1; g.ear.set(0, 4.3, 0); g.world.rainAt.value.set(0, 0, 0); done?.();
  }

  update(dt) {
    if (!this.active) return; const g = this.g, s = this.shot; this.t += dt; this.total += dt;
    g.cab.visible = false;
    while (s.at && this.cue < s.at.length && this.t >= s.at[this.cue][0]) s.at[this.cue++][1]();
    if (!this.active) return;
    const c = this.cam;
    if (this.vr) {
      c.pos.copy(this.viewer.position); if (s.secs - this.t < 0.14 && !s.until) g.fade.k.value = Math.max(g.fade.k.value, 1 - (s.secs - this.t) / 0.14);
      g.fade.mesh.position.copy(g.input.head.pos); this.title.mesh.position.set(0, -0.5, -2.7); this.title.mesh.scale.setScalar(1); this.hint.mesh.position.set(0, -0.92, -2.5); this.hint.mesh.scale.setScalar(1.35);
      this.tellHow(); const H = g.input.hands, held = g.input.controllersInUse ? H.every((h) => h.tracked && h.fist) : H.some((h) => h.tracked && h.palmForward); this.armed ||= !held; this.palm = held && this.armed ? this.palm + dt : 0; /* a palm still up from the winning blast must drop first */ if (this.palm > PALM_HOLD && this.total > 1) return this.skip();
    } else {
      const k = this.still ? 0.5 : ease(clamp(this.t / s.secs, 0, 1)), cam = g.camera, n = this.still ? 0 : 1, T = this.total; s.cam(k, c);
      cam.position.copy(c.pos); cam.position.x += Math.sin(T * 1.7) * 0.02 * n; cam.position.y += Math.sin(T * 2.3 + 1) * 0.016 * n + (Math.random() - 0.5) * g.shake * 0.07 * n; cam.lookAt(c.look); cam.fov = c.fov * (cam.aspect < 1 ? 1.35 : 1); cam.updateProjectionMatrix();
      const h = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), size = Math.min(h * 0.62, (h * cam.aspect * 0.92) / 1.9); g.fade.mesh.position.set(0, 0, 0); this.title.mesh.position.set(0, -h * 0.27, -1); this.title.mesh.scale.setScalar(size); this.hint.mesh.position.set(0, -h * 0.455, -1); this.hint.mesh.scale.setScalar(size * 0.62);
    }
    g.ear.copy(c.pos); g.world.rainAt.value.set(c.pos.x, 0, c.pos.z + 5);
    if ((this.titleT -= dt) <= 0) this.title.show(false); this.title.update(dt); this.hint.update(dt);
    if (s.until ? s.until() || this.t > (s.max || 12) : this.t >= s.secs) this.next();
  }
}

const set = (o, p, l, fov) => { o.pos.copy(p); o.look.copy(l); o.fov = fov; }, mix = (a, b, k) => _p.copy(a).lerp(b, k);

/** Start-up: service arms finish, the eyes come on, the robot rises. */
export function launchShots(g) {
  const c = g.cinema, at = g.heroAt, fwd = V(-Math.sin(at.yaw), 0, -Math.cos(at.yaw)), side = V(fwd.z, 0, -fwd.x), O = V(at.x, 0, at.z), pt = (f, s, y) => O.clone().addScaledVector(fwd, f).addScaledVector(side, s).setY(y), head = () => g.selfPoser.joints.head.clone().applyMatrix4(g.heroRoot);
  const a0 = pt(6.2, 3.1, 0.7), a1 = pt(5.1, 2.3, 1.2), b0 = pt(3.7, 0.9, 4.0), b1 = pt(2.6, 0.55, 4.45), c0 = pt(5.4, -1.2, 0.6), c1 = pt(4.4, -0.9, 0.85);
  return [
    { secs: 3.1, cam: (k, o) => set(o, mix(a0, a1, k), _a.set(O.x, 3.7 + k * 0.6, O.z), 48), vr: { pos: pt(5.4, 2.2, 1.5), look: O }, start: () => { g.wake = g.wakeTo = 0; g.working = true; g.heroGlow.value = 0.02; }, at: [[2.1, () => { g.working = false; g.audio.play('servo', { gain: 0.5 }); }]] },
    { secs: 2.7, cam: (k, o) => set(o, mix(b0, b1, k), _a.copy(head()), 40), vr: { pos: pt(3.6, 0.6, 3.5), look: O }, start: () => { g.working = false; }, at: [[0.55, () => { g.audio.play('boot', { gain: 0.8 }); g.wakeGlow = true; }], [1.0, () => { g.wakeTo = 1; g.audio.play('servo', { gain: 0.45, rate: 0.7 }); }], [1.9, () => { for (const s of [-1, 1]) g.fx.puff(pt(0.2, s * 1.2, 4.6), 5, { size: 0.9, speed: 1.6, life: 1.3, color: [0.4, 0.43, 0.46] }); }]] },
    { secs: 2.6, cam: (k, o) => set(o, mix(c0, c1, k), _a.set(O.x, 3.5, O.z), 56), vr: { pos: pt(5.0, -1.1, 1.4), look: O }, start: () => { g.wake = g.wakeTo = 1; g.wakeGlow = true; c.say('ROBO WAR XR', 'Your machine is ready', '#ffb01c', 2.3); g.audio.play('horn', { gain: 0.5 }); g.shake = 0.4; }, at: [[0.15, () => { for (const s of [-1, 1]) { g.fx.splash(pt(0.3, s * 0.85, 0), 1.8); g.fx.puff(pt(0, s * 1.5, 1.2), 4, { size: 1.3, speed: 2, life: 1.6, color: [0.36, 0.39, 0.42] }); } g.audio.play('step', { gain: 0.8 }); }]] },
  ];
}

/** An opponent comes through the gate, crosses the yard, and announces itself. The fight simulation keeps running underneath. */
export function entranceShots(g) {
  const e = g.enemy, big = e.o.id === 'mark5', s = g.level % 2 ? -1 : 1, c = g.cinema, chest = e.world.chest, head = e.world.head, gap = big ? 1.35 : 1;
  const a0 = V(s * 5.2, 0.8, -31), a1 = V(s * 4.2, 1.2, -29.5), b0 = V(-s * 4.3, 6.6, 6.4), b1 = V(-s * 4.0, 5.9, 5.2), follow = V(0, 4, GATE.z), arrive = () => { if (e.state === 'enter') { e.pos.set(0, 0, -e.melee); e.spawn({ instant: true }); } };
  return [
    { secs: 2.3, skip: arrive, hero: false, cam: (k, o) => { follow.lerp(_a.copy(chest).setY(chest.y * 0.92), 0.12); set(o, mix(a0, a1, k), follow, 54); }, vr: { pos: V(s * 6.2, 1.7, -27), look: V(0, 3, GATE.z) }, start: () => { follow.set(0, 5, GATE.z); g.shake = 0.5; c.say(`ROUND ${g.level + 1}`, '', '#ffffff', 1.5); for (let i = 0; i < 3; i++) g.fx.ring(V(0, GATE.y, GATE.z + 1 + i * 0.5), 14 + i * 5, [1, 0.5, 0.15], 0.8 + i * 0.25); g.fx.flashLight(V(0, 5, GATE.z + 4), [1, 0.5, 0.15], 9, 1.2); } },
    { secs: 3, hero: true, until: () => e.state !== 'enter', cam: (k, o) => set(o, mix(b0, b1, k), _a.set(0, 3.4, -11), 50), vr: { pos: V(-s * 4.0, 5.4, 5.4), look: V(0, 3, -12) } },
    { secs: 1.95, hero: false, cam: (k, o) => { _b.set(s * 1.25 * gap, -0.75, 3.3 * gap).lerp(_p.set(s * 0.8 * gap, -0.45, 2.5 * gap), k).add(head); set(o, _b, _a.copy(head).setY(head.y - 0.12), 46); }, vr: { pos: V(s * 1.7, 3.3, -e.melee + 3.6 * gap), look: V(0, 4, -e.melee) }, start: () => c.say(e.o.name, e.o.tagline, '#ff7a2a', 1.9), at: [[0.36, () => { g.shake = 0.9; }]] },
  ];
}

/** Knockout: both machines in profile in slow motion, then the blast with the winner standing behind it. */
export function finisherShots(g, last) {
  const e = g.enemy, c = g.cinema, z = (e.pos.z || -4.5) / 2, far = e.o.id === 'mark5' ? 2.6 : 0, a0 = V(8.6 + far, 2.2, z + 0.6), a1 = V(6.8 + far, 1.5, z - 0.4 - far * 0.3), b0 = V(-3.6, 0.8, e.pos.z - 7.2), b1 = V(-2.9, 1.0, e.pos.z - 5.9), d0 = V(3.4, 0.9, 7.6), d1 = V(2.5, 1.2, 6.2);
  const shots = [
    { secs: 1.7, cam: (k, o) => set(o, mix(a0, a1, k), _a.set(0, 3.1, z), 50), vr: { pos: V(6.4 + far * 0.5, 1.8, z), look: V(0, 3, z) }, start: () => c.say('KNOCKOUT', '', '#ffb01c', 1.6) },
    { secs: 2.6, until: () => g.state !== 'ko', cam: (k, o) => set(o, mix(b0, b1, k), _a.set(0, 3.5, -1), 52), vr: { pos: V(-4.2, 1.7, e.pos.z - 6.4), look: V(0, 3, 0) } },
  ];
  if (last) shots.push({ secs: 3.6, cam: (k, o) => set(o, mix(d0, d1, k), _a.set(0, 4.4, -9), 54), vr: { pos: V(3.2, 1.8, 6.4), look: V(0, 4, -10) }, start: () => { c.say('GATE CHAMPION', 'The yard is yours', '#ffd34d', 3.3); g.audio.play('horn', { gain: 0.6 }); }, at: [0.2, 0.9, 1.6, 2.3].map((t, i) => [t, () => { const p = V((i % 2 ? 1 : -1) * (7 + i), 9 + (i % 3) * 2, -24); g.fx.burst(p, 2.4, i % 2 ? [1, 0.6, 0.15] : [0.35, 0.8, 1]); g.audio.play('blast', { gain: 0.35, rate: 0.7 }); }]) });
  return shots;
}
