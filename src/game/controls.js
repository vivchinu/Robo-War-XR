// Cockpit controls worked by hand: levers, a horn pull, switches, the two monitors and the hologram.
// Pure logic (no DOM, no renderer), unit-tested. Pilot space, metres. The Game decides what each control does.
import { Vector3 } from 'three';

export const GRAB = {
  reach: 0.075,   // a closing hand this near a handle takes hold of it
  notice: 0.14,   // an open hand this near lights it up
  speed: 0.95,    // anything faster is a punch passing by
  close: 0.16,    // seconds after closing in which a hold can still begin
  open: 0.07,     // seconds a hand must stay open to let go
  lost: 0.35,     // seconds a hidden hand keeps its hold
  slip: 0.24,     // a hand pulled this far from the handle loses it
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), damp = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt)), smooth = (t) => t * t * (3 - 2 * t);
const _p = new Vector3(), _q = new Vector3(), _d = new Vector3();

/** Where a hand holds things: just in front of the palm, or between the fingertips of a pinch. */
export function gripPoint(h, out) { return h.pinch && !h.fist ? out.addVectors(h.pos[4], h.pos[9]).multiplyScalar(0.5) : out.copy(h.palm).addScaledVector(h.normal, 0.028).addScaledVector(h.fingers, 0.008); }

/** A handle: something with a grip that a closed hand can hold. */
class Handle {
  constructor(id, side, half = 0.045) { this.id = id; this.side = side; this.half = half; this.holder = -1; this.glow = 0; this.at = new Vector3(); }
  /** Nearest point of the handle bar, which lies along x. */
  near(p, out) { this.grip(out); out.x += clamp(p.x - out.x, -this.half, this.half); return out; }
  distance(p) { return this.near(p, _q).distanceTo(p); }
  begin() {} end() {} tick() {}
}

/** Turns about x at `pivot`. stops: angles it rests at. Without a holder it falls into the nearest stop, or back to `home` if it is a spring lever. */
export class Lever extends Handle {
  constructor(id, side, { pivot, grip, min, max, stops = null, stop = 0, home = null, fire = null }) {
    super(id, side); this.pivot = new Vector3(...pivot); this.arm = grip[1] - pivot[1]; Object.assign(this, { min, max, stops, stop, home, fire }); this.angle = stops ? stops[stop] : home; this.armed = true; this.off = 0;
  }
  grip(out) { return out.set(this.pivot.x, this.pivot.y + Math.cos(this.angle) * this.arm, this.pivot.z + Math.sin(this.angle) * this.arm); }
  bearing(p) { return Math.atan2(p.z - this.pivot.z, Math.max(0.04, p.y - this.pivot.y)); }
  begin(p) { this.off = this.angle - this.bearing(p); }
  drag(p, dt, emit) {
    this.off = damp(this.off, 0, 5, dt); const a = clamp(this.bearing(p) + this.off, this.min, this.max); this.turn(a, dt, emit, 32);
  }
  turn(a, dt, emit, rate) {
    if (this.stops) { const s = this.nearest(a), d = a - this.stops[s]; a = this.stops[s] + d * clamp(Math.abs(d) / 0.14, 0.25, 1); if (s !== this.stop) { this.stop = s; emit(this.id, s); } } // each stop pulls the lever in a little, so it can be felt
    this.angle = damp(this.angle, a, rate, dt);
    if (this.fire !== null) { if (this.armed && this.angle > this.fire) { this.armed = false; emit(this.id, 1); } else if (this.angle < this.home + 0.2) this.armed = true; }
  }
  nearest(a) { let b = 0; this.stops.forEach((v, i) => { if (Math.abs(v - a) < Math.abs(this.stops[b] - a)) b = i; }); return b; }
  tick(dt, emit) { this.turn(this.stops ? this.stops[this.stop] : this.home, dt, emit, 14); }
  /** One operation without a hand, 0..1: the next stop, or a full pull. */
  auto(k, dt, emit) { if (this.stops) { if (this.next === undefined) this.next = (this.stop + 1) % this.stops.length; this.turn(this.stops[this.next], dt, emit, 16); } else this.turn(k < 0.75 ? this.max : this.home, dt, emit, 16); }
}

/** A handle on a cable that springs back. */
export class Pull extends Handle {
  constructor(id, side, { grip, travel = 0.075, fire = 0.04 }) { super(id, side); this.home = new Vector3(...grip); this.pos = this.home.clone(); this.off = new Vector3(); Object.assign(this, { travel, fire }); this.armed = true; this.vel = 0; }
  grip(out) { return out.copy(this.pos); }
  begin(p) { this.off.subVectors(this.pos, p); }
  drag(p, dt, emit) { this.off.multiplyScalar(Math.exp(-dt * 4)); _p.copy(p).add(this.off).sub(this.home); this.to(clamp(_p.x, -0.035, 0.035), clamp(_p.y, -this.travel, 0), clamp(_p.z, -0.035, 0.035), dt, emit, 34); }
  to(x, y, z, dt, emit, rate) {
    _d.set(x, y, z).add(this.home); this.pos.lerp(_d, 1 - Math.exp(-rate * dt)); const down = this.home.y - this.pos.y;
    if (this.armed && down > this.fire) { this.armed = false; emit(this.id, 1); } else if (down < this.fire * 0.4) this.armed = true;
  }
  tick(dt, emit) { this.to(0, 0, 0, dt, emit, 11); }
  auto(k, dt, emit) { this.to(0, k < 0.7 ? -this.travel : 0, 0, dt, emit, 18); }
}

/** A flat panel that floats where it is left. box: how far it may go, so it never covers the middle of the view. */
export class Panel extends Handle {
  constructor(id, side, pos, { size = [0.112, 0.075], box }) { super(id, side); this.home = pos.clone(); this.pos = pos.clone(); this.size = size; this.box = box; this.off = new Vector3(); }
  frame() { this.z = _d.copy(this.pos).normalize().negate().clone(); this.x = new Vector3(this.z.z, 0, -this.z.x).normalize(); this.y = new Vector3().crossVectors(this.z, this.x); } // faces the pilot
  grip(out) { return out.copy(this.pos); }
  near(p, out) { this.frame(); _d.subVectors(p, this.pos); return out.copy(this.pos).addScaledVector(this.x, clamp(_d.dot(this.x), -this.size[0], this.size[0])).addScaledVector(this.y, clamp(_d.dot(this.y), -this.size[1], this.size[1])); }
  begin(p) { this.off.subVectors(this.pos, p); }
  drag(p, dt) { _p.copy(p).add(this.off); this.set(_p, 1 - Math.exp(-26 * dt)); }
  set(p, k = 1) { const b = this.box; _p.set(this.side * clamp(p.x * this.side, b[0], b[1]), clamp(p.y, b[2], b[3]), clamp(p.z, b[4], b[5])); this.pos.lerp(_p, k); }
  end(emit) { emit(this.id, this.pos); }
}

/** A row of rocker switches pressed with a fingertip. */
export class Switches {
  constructor(list) { this.list = list.map((s) => ({ ...s, pivot: new Vector3(...s.pivot), on: true, angle: -0.17, dip: 0, glow: 0 })); this.wait = 0; this.armed = [false, false]; }
  /** The switch under a fingertip, or -1. */
  under(t) { let best = -1, d = 0.026; this.list.forEach((s, i) => { if (Math.abs(t.x - s.pivot.x) > 0.036 || t.y - s.pivot.y > 0.05 || t.y - s.pivot.y < -0.03) return; const z = Math.abs(t.z - s.pivot.z); if (z < d) { d = z; best = i; } }); return best; }
  flip(i, emit) { const s = this.list[i]; s.on = !s.on; this.wait = 0.45; emit(s.name, s.on); }
  update(tips, dt, emit) {
    this.wait = Math.max(0, this.wait - dt); const near = [-1, -1];
    tips.forEach((t, h) => {
      const i = t ? this.under(t) : -1; near[h] = i; if (i < 0) { this.armed[h] = false; return; } const s = this.list[i], high = t.y - s.pivot.y;
      if (high > 0.013) this.armed[h] = true; s.dip = Math.max(s.dip, clamp((0.012 - high) / 0.012, 0, 1));
      if (high < 0.006 && this.armed[h] && this.wait === 0) { this.armed[h] = false; this.flip(i, emit); }
    });
    this.list.forEach((s, i) => { s.angle = damp(s.angle, s.on ? -0.17 : 0.17, 28, dt); s.dip = damp(s.dip, 0, 18, dt); s.glow = damp(s.glow, near.includes(i) ? 1 : 0, 14, dt); });
    return near;
  }
}

/** The hologram: an open hand passing close by spins it. */
export class Globe {
  constructor(at, radius = 0.075) { this.at = at; this.radius = radius; this.yaw = 0; this.rate = 0; this.touched = false; }
  update(hands, dt) {
    this.touched = false;
    for (const h of hands) {
      if (!h.tracked || h.fist) continue; _d.subVectors(h.palm, this.at); const flat = Math.hypot(_d.x, _d.z); if (flat > this.radius + 0.075 || Math.abs(_d.y) > 0.13) continue;
      this.touched = true; const r = Math.max(flat, 0.05), w = (_d.z * h.velocity.x - _d.x * h.velocity.z) / (r * r); this.rate = damp(this.rate, clamp(w, -14, 14), 16, dt);
    }
    if (!this.touched) { this.rate *= Math.exp(-dt * 0.9); if (Math.abs(this.rate) < 0.5) { const turn = Math.round(this.yaw / (Math.PI * 2)) * Math.PI * 2; this.yaw = damp(this.yaw, turn, 1.1, dt); this.rate *= Math.exp(-dt * 4); } } // comes to rest facing the way the robot faces
    this.yaw += this.rate * dt; return this.yaw;
  }
}

export class Controls {
  /** spec: `controls` from the cockpit model. on(id, value): called when a control is operated. */
  constructor(spec, on, { power = 1, screens = [] } = {}) {
    this.on = on; this.emit = (id, v) => { this.last = id; on(id, v); };
    this.power = new Lever('power', -1, { ...spec.power, min: -0.56, max: 0.56, stops: [-0.48, 0, 0.48], stop: power }); // forward ATTACK, middle EVEN, back SHIELD
    this.vent = new Lever('vent', 1, { ...spec.vent, min: -0.5, max: 0.56, home: -0.46, fire: 0.3 });
    this.horn = new Pull('horn', 1, spec.horn);
    this.screens = screens.map((p, i) => new Panel(i ? 'screenR' : 'screenL', i ? 1 : -1, p, { box: [0.36, 0.64, -0.02, 0.31, -0.62, -0.36] }));
    this.switches = new Switches(spec.switches); this.globe = new Globe(new Vector3(...spec.globe).add(new Vector3(0, 0.055, 0)));
    this.handles = [this.power, this.vent, this.horn, ...this.screens];
    this.hand = [0, 1].map(() => ({ held: null, shut: 0, open: 0, lost: 0, k: 0, snap: new Vector3(), want: new Vector3(), over: null, point: new Vector3() })); this.job = null; this.hot = null;
  }
  /** True while a hand is working a control, so the robot must not copy it. */
  busy(i) { return !!this.hand[i].held || (!!this.job && this.job.hand === i); }
  release() { this.hand.forEach((s) => { if (s.held) this.drop(s); s.over = null; }); this.job = null; }
  drop(s) { s.held.holder = -1; s.held.end(this.emit); s.held = null; s.open = 0; s.shut = 99; }

  /** hands: the two HandStates. enabled: false while the pilot cannot reach controls (cinematics). ray: {from, dir, down} for a mouse. */
  update(hands, dt, { enabled = true, tips = [null, null], ray = null } = {}) {
    if (!enabled) this.release();
    hands.forEach((h, i) => {
      const s = this.hand[i]; s.over = null; if (!enabled) return; const shut = h.fist || h.pinch; s.shut = shut ? s.shut + dt : 0;
      if (h.tracked) gripPoint(h, s.point);
      if (s.held) {
        s.lost = h.tracked ? 0 : s.lost + dt; s.open = h.tracked && !shut ? s.open + dt : 0;
        if (h.tracked) s.held.drag(s.point, dt, this.emit);
        if (s.open > GRAB.open || s.lost > GRAB.lost || s.held.distance(s.point) > GRAB.slip) this.drop(s); else { s.held.near(s.point, s.want).sub(s.point); return; }
      }
      if (!h.tracked || ray) return;
      let best = null, d = GRAB.notice; for (const c of this.handles) { if (c.holder >= 0) continue; const x = c.distance(s.point); if (x < d) { d = x; best = c; } }
      if (h.speed > GRAB.speed) return;
      if (best && !shut) s.over = best;
      if (best && d < GRAB.reach && shut && s.shut < GRAB.close) { s.held = best; best.holder = i; s.lost = s.open = 0; best.begin(s.point); this.emit('grab', best.id); }
    });
    if (ray && enabled) this.mouse(ray, dt); else this.hot = null;
    for (const c of this.handles) { if (c.holder < 0 && c !== this.job?.c) c.tick(dt, this.emit); c.glow = damp(c.glow, c.holder >= 0 ? 0.5 : c === this.hot || this.hand.some((s) => s.over === c) ? 1 : 0, 14, dt); }
    const near = this.switches.update(enabled ? tips : [null, null], dt, this.emit); if (ray && typeof this.hot === 'number') this.switches.list[this.hot].glow = 1;
    this.globe.update(enabled && !ray ? hands.filter((_, i) => !this.busy(i)) : [], dt);
    if (!ray) this.hot = near.find((n) => n >= 0) ?? this.hand.find((s) => s.held || s.over)?.held ?? this.hand.find((s) => s.over)?.over ?? (this.globe.touched ? 'globe' : null);
    this.hand.forEach((s, i) => { const on = s.held || (this.job?.hand === i && this.job.k > 0.2 && this.job.k < 0.85 && this.job.c.near); s.k = damp(s.k, on ? 1 : 0, on ? 26 : 16, dt); if (this.job?.hand === i && on) { gripPoint(hands[i], _p); this.job.c.near(_p, s.want).sub(_p); } s.snap.copy(s.want).multiplyScalar(s.k); }); // the glove closes on the handle itself
  }

  // ---- mouse and keyboard
  /** The control under a ray, or null. Switches come back as their index. */
  pick(from, dir) {
    let best = null, d = 0.075; const test = (at, k, c) => { _d.subVectors(at, from); const L = _d.length(), a = Math.acos(clamp(_d.dot(dir) / L, -1, 1)) / k; if (a < d) { d = a; best = c; } };
    for (const c of this.handles) test(c.grip(_q), c.size ? 1.9 : 1.1, c); this.switches.list.forEach((s, i) => test(s.pivot, 0.5, i)); return best;
  }
  mouse({ from, dir, down }, dt) {
    const drag = this.dragging; this.hot = drag || this.pick(from, dir);
    if (drag) { if (!down) { drag.c.end(this.emit); this.dragging = null; } else drag.c.set(_q.copy(dir).multiplyScalar(drag.far).add(from), 1 - Math.exp(-20 * dt)); this.hot = drag.c; }
    const J = this.job; if (!J) return; J.t += dt; J.k = J.t / 0.95; if (J.k > 0.25) { if (J.sw !== undefined) { if (!J.done) { J.done = true; this.switches.list[J.sw].dip = 1; this.switches.flip(J.sw, this.emit); } } else J.c.auto(smooth(clamp((J.k - 0.25) / 0.6, 0, 1)), dt, this.emit); }
    if (J.k >= 1) { J.c.next = undefined; this.job = null; }
  }
  /** Works a control for a mouse or key player. what: a handle, its id, or a switch index. */
  operate(what, from = null) {
    if (this.job) return false; if (typeof what === 'string') what = this[what]; if (what === null || what === undefined) return false;
    if (what instanceof Panel) { this.dragging = { c: what, far: from ? what.pos.distanceTo(from) : 0.7 }; return true; }
    const sw = typeof what === 'number' ? what : undefined, s = sw === undefined ? null : this.switches.list[sw]; this.job = { c: s ? { grip: (o) => o.copy(s.pivot) } : what, sw, hand: s ? 1 : what.side < 0 ? 0 : 1, t: 0, k: 0 }; return true;
  }
}
