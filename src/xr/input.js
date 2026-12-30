// Turns WebXR hands, controllers or mouse+keyboard into the same two HandStates in pilot space.
import * as THREE from 'three';
import { createHandState, analyzeHand } from './gestures.js';
import { poseHand, POSES, lerpPose, createJointSet } from './syntheticHand.js';
import { HandStabilizer, patchHand } from './tracking.js';
import { robotToPilot } from '../game/mapping.js';

const _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _e = new THREE.Euler(), _v = new THREE.Vector3();
const HALF = Math.PI / 2;

/** Common wrist orientations. side: -1 left, +1 right. */
export const ORIENT = {
  palmForward: (side, out = new THREE.Quaternion()) => out.setFromEuler(_e.set(HALF, 0, 0, 'YXZ')),
  fistForward: (side, out = new THREE.Quaternion()) => out.setFromEuler(_e.set(0, side * 0.12, -side * 0.55, 'YXZ')),
  guard: (side, out = new THREE.Quaternion()) => out.setFromEuler(_e.set(HALF * 0.92, side * 1.9, 0, 'YXZ')),
  rest: (side, out = new THREE.Quaternion()) => out.setFromEuler(_e.set(0.35, side * 0.15, -side * 0.9, 'YXZ')),
  palmDown: (side, out = new THREE.Quaternion()) => out.setFromEuler(_e.set(0.1, 0, 0, 'YXZ')),
};

export class PilotInput {
  constructor(rig, camera) {
    this.rig = rig; this.camera = camera;
    this.left = createHandState('left'); this.right = createHandState('right');
    this.hands = [this.left, this.right];
    this.head = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
    this.neutral = new THREE.Vector3();  // slow-moving "standing still" head position
    this.lean = new THREE.Vector3();     // head offset from neutral
    this.mode = 'none';                  // 'xr' | 'desktop'
    this.ray = { from: this.head.pos, dir: new THREE.Vector3(0, 0, -1), down: false }; this.onClick = null; // the mouse pointer, and who gets first call on a click
    this.buf = new Float32Array(25 * 16); this.ok = new Array(25).fill(true);
    this.steady = [new HandStabilizer(), new HandStabilizer()]; this.raw = [createJointSet(), createJointSet()]; this.memory = [createJointSet(), createJointSet()];
    this.spaces = new WeakMap();
    this.handSourceSeen = false; this.controllersInUse = false;
    this.desk = { aim: new THREE.Vector2(), keys: new Set(), punch: [9, 9], blast: [0, 0], push: [9, 9], grab: 0, throwT: 9, lean: 0, duck: 0, yaw: 0, pitch: 0 };
  }

  /** Put the pilot's current head position at the cockpit eye point, facing the arena. */
  calibrate() {
    if (this.mode !== 'xr') { this.neutral.set(0, 0, 0); return; }
    this.rig.updateMatrix(); _m.copy(this.rig.matrix).invert();
    const p = _p.copy(this.head.pos).applyMatrix4(_m);
    const q = _q.setFromRotationMatrix(_m).multiply(this.head.quat);
    _v.set(0, 0, -1).applyQuaternion(q); _v.y = 0;
    const yaw = _v.lengthSq() > 0.01 ? Math.atan2(-_v.x, -_v.z) : 0;
    this.rig.quaternion.setFromEuler(_e.set(0, -yaw, 0, 'YXZ'));
    this.rig.position.copy(p).applyQuaternion(this.rig.quaternion).negate();
    this.rig.updateMatrix(); this.rig.updateMatrixWorld(true);
    this.neutral.set(0, 0, 0); this.head.pos.set(0, 0, 0);
    for (const h of this.hands) h._hasPrev = false; for (const s of this.steady) s.reset();
  }

  trackNeutral(dt) { // forgives slow shifts in posture without absorbing a deliberate dodge
    this.lean.subVectors(this.head.pos, this.neutral);
    if (Math.abs(this.lean.x) < 0.09 && Math.abs(this.lean.y) < 0.1) this.neutral.lerp(this.head.pos, 1 - Math.exp(-dt / 5));
  }

  updateXR(frame, refSpace, session, dt) {
    this.mode = 'xr';
    this.rig.updateMatrix();
    const rm = this.rig.matrix;
    const vp = frame.getViewerPose(refSpace);
    if (vp) { _m.fromArray(vp.transform.matrix).premultiply(rm); _m.decompose(this.head.pos, this.head.quat, _s); }
    const seen = [false, false];
    this.controllersInUse = false;
    for (const src of session.inputSources) {
      const i = src.handedness === 'left' ? 0 : src.handedness === 'right' ? 1 : -1;
      if (i < 0) continue;
      const h = this.hands[i];
      if (src.hand) {
        this.handSourceSeen = true;
        if (this.readHand(frame, refSpace, src.hand, i, rm)) { h.source = 'hand'; seen[i] = true; }
      } else if (src.gripSpace) {
        const pose = frame.getPose(src.gripSpace, refSpace);
        this.controllersInUse = true; h.pad = src.gamepad;
        if (pose) { this.fromController(pose, src.gamepad, this.raw[i], i ? 1 : -1, rm); h.source = 'controller'; seen[i] = true; }
      }
    }
    this.hands.forEach((h, i) => { h.seen = seen[i]; h.tracked = this.steady[i].update(seen[i] ? this.raw[i] : null, dt, h); analyzeHand(h, dt); });
    this.trackNeutral(dt);
  }

  /** Reads 25 joints into raw[i]. Joints the cameras cannot place are filled in from the last full view of the hand. */
  readHand(frame, refSpace, hand, i, rm) {
    let spaces = this.spaces.get(hand);
    if (!spaces) { spaces = [...hand.values()]; this.spaces.set(hand, spaces); }
    const buf = this.buf, raw = this.raw[i], ok = this.ok.fill(true);
    if (!frame.fillPoses || !frame.fillPoses(spaces, refSpace, buf)) for (let j = 0; j < 25; j++) { const p = frame.getJointPose(spaces[j], refSpace); if (p) buf.set(p.transform.matrix, j * 16); else ok[j] = false; }
    for (let j = 0; j < 25; j++) { if (ok[j] && Number.isNaN(buf[j * 16 + 12])) ok[j] = false; if (ok[j]) _m.fromArray(buf, j * 16).premultiply(rm).decompose(raw.pos[j], raw.quat[j], _s); }
    return patchHand(raw, ok, this.memory[i]);
  }

  /** Controllers: grip or trigger closes the fist, so the game is still playable without hand tracking. */
  fromController(pose, pad, out, side, rm) {
    _m.fromArray(pose.transform.matrix).premultiply(rm).decompose(_p, _q, _s);
    // grip frame -> wrist frame (see the WebXR gripSpace definition)
    const g = new THREE.Matrix4().makeRotationFromQuaternion(_q), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
    g.extractBasis(x, y, z);
    const wx = z.clone().multiplyScalar(side), wy = x.clone().multiplyScalar(side), wz = y.clone();
    _q2.setFromRotationMatrix(new THREE.Matrix4().makeBasis(wx, wy, wz));
    _q2.multiply(_q.setFromAxisAngle(_v.set(0, 1, 0), side * 0.6)); // the rod sits across the palm at an angle: bring the knuckles up to the aim line
    _p.addScaledVector(_v.set(0, 0, 1).applyQuaternion(_q2), 0.07);
    const close = Math.max(pad?.buttons[0]?.value || 0, pad?.buttons[1]?.value || 0);
    poseHand(out, side < 0 ? 'left' : 'right', _p, _q2, lerpPose(POSES.open, POSES.fist, close));
  }

  // ------------------------------------------------------------------ desktop
  bindDesktop(el) {
    const d = this.desk, on = (t, f, o) => el.addEventListener(t, f, o);
    this.unbind = [];
    const add = (target, type, fn) => { target.addEventListener(type, fn); this.unbind.push(() => target.removeEventListener(type, fn)); };
    add(window, 'mousemove', (e) => d.aim.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2));
    add(window, 'mouseup', () => { this.ray.down = false; });
    add(el, 'mousedown', (e) => { if (e.button === 0 && this.onClick?.()) { this.ray.down = true; return; } const i = e.button === 2 ? 1 : 0; if (d.punch[i] > 0.34 && !d.keys.has('Space')) d.punch[i] = 0; });
    add(el, 'contextmenu', (e) => e.preventDefault());
    add(window, 'keydown', (e) => { if (e.repeat) return; d.keys.add(e.code); if (e.code === 'KeyF') { if (d.grab === 0) d.grab = 0.001; else if (d.grab > 1.1) { d.grab = 0; d.throwT = 0; } } if (e.code === 'Space') e.preventDefault(); });
    add(window, 'keyup', (e) => { d.keys.delete(e.code); if (e.code === 'KeyQ') d.push[0] = 0; if (e.code === 'KeyE') d.push[1] = 0; });
    add(window, 'blur', () => d.keys.clear());
  }
  unbindDesktop() { this.unbind?.forEach((f) => f()); this.unbind = null; }

  updateDesktop(dt) {
    this.mode = 'desktop';
    const d = this.desk, k = d.keys, ease = (t) => t * t * (3 - 2 * t), clamp = (v) => Math.min(1, Math.max(0, v));
    const want = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    d.lean += (want * 0.24 - d.lean) * Math.min(1, dt * 11); d.duck += ((k.has('KeyS') ? -0.26 : 0) - d.duck) * Math.min(1, dt * 11);
    d.yaw += (-d.aim.x * 0.42 - d.yaw) * Math.min(1, dt * 7); d.pitch += (d.aim.y * 0.24 - 0.05 - d.pitch) * Math.min(1, dt * 7);
    this.head.pos.set(d.lean, d.duck, 0); this.head.quat.setFromEuler(_e.set(d.pitch, d.yaw, -d.lean * 0.35, 'YXZ'));
    this.rig.position.set(0, 0, 0); this.rig.quaternion.identity();
    this.camera.position.copy(this.head.pos); this.camera.quaternion.copy(this.head.quat);
    // Direction under the mouse pointer
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const ray = _v.set(d.aim.x * tan * this.camera.aspect, d.aim.y * tan, -1).normalize().applyQuaternion(this.head.quat).clone(); this.ray.dir.copy(ray);
    const aimAt = (reach) => robotToPilot(ray.clone().multiplyScalar(reach / Math.max(0.4, -ray.z)), new THREE.Vector3());
    const guard = k.has('Space'), over = k.has('KeyR');
    if (d.grab > 0) d.grab += dt;
    d.throwT += dt;
    this.hands.forEach((h, i) => {
      const s = i ? 1 : -1, pos = _p.set(s * 0.19 + this.head.pos.x * 0.6, -0.3 + this.head.pos.y * 0.5, -0.31);
      const q = ORIENT.rest(s, _q); let pose = POSES.relaxed;
      pos.y += Math.sin(performance.now() * 0.0016 + i) * 0.006;
      d.punch[i] += dt; d.push[i] += dt;
      const blastKey = k.has(i ? 'KeyE' : 'KeyQ');
      if (d.use?.i === i) { pos.copy(d.use.p); if (d.use.poke) { pos.y += 0.02; pos.z += 0.17; ORIENT.palmDown(s, q); pose = POSES.point; } else { pos.y += 0.02; pos.z += 0.085; ORIENT.fistForward(s, q); pose = POSES.fist; } }
      else if (over) { pos.set(s * 0.12, -0.16, -0.5); ORIENT.palmForward(s, q); pose = POSES.open; }
      else if (guard) { pos.set(s * 0.125 + this.head.pos.x, -0.17 + this.head.pos.y, -0.27); ORIENT.guard(s, q); pose = POSES.fist; }
      else if (i === 1 && (d.grab > 0 || d.throwT < 0.45)) {
        ORIENT.palmDown(s, q);
        if (d.grab > 0) { pos.copy(aimAt(2.5)); pose = d.grab < 0.6 ? POSES.open : POSES.fist; if (d.grab > 1) pos.lerp(_s.set(0.24, -0.24, -0.34), clamp((d.grab - 1) * 3)); }
        else { const t = clamp(d.throwT / 0.2); pos.set(0.24, -0.24, -0.34).lerp(aimAt(3.6), ease(t)); pose = d.throwT > 0.13 ? POSES.open : POSES.fist; }
      } else if (d.punch[i] < 0.42) {
        const t = d.punch[i], a = t < 0.13 ? ease(t / 0.13) : 1 - ease(clamp((t - 0.17) / 0.25));
        pos.lerp(aimAt(3.7), a); ORIENT.fistForward(s, q); pose = POSES.fist;
      } else if (blastKey || d.push[i] < 0.3) {
        ORIENT.palmForward(s, q); pose = POSES.open; pos.set(s * 0.17, -0.2, -0.32);
        if (!blastKey) pos.z -= 0.24 * ease(clamp(d.push[i] / 0.14));
      }
      // ease between poses so motion has believable speed
      const cur = this._deskCur ||= [{ p: pos.clone(), q: q.clone(), c: { curl: [0, 0, 0, 0, 0], spread: 0 } }, { p: pos.clone(), q: q.clone(), c: { curl: [0, 0, 0, 0, 0], spread: 0 } }];
      const c = cur[i], r = Math.min(1, dt * (d.punch[i] < 0.42 || d.throwT < 0.45 || d.push[i] < 0.3 ? 60 : 16));
      c.p.lerp(pos, r); c.q.slerp(q, Math.min(1, dt * 18)); lerpPose(c.c, pose, Math.min(1, dt * 20), c.c);
      poseHand(h, h.handedness, c.p, c.q, c.c);
      h.tracked = true; h.source = 'synthetic';
      analyzeHand(h, dt);
    });
    this.trackNeutral(dt);
  }
}
