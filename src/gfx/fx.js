// Fire, smoke, sparks, flashes, lightning, scorch marks and debris. Motion is computed in the vertex shader; the CPU only writes new spawns.
// Every bright event also feeds the moving light in materials.js, so robots, ground and cockpit light up with it.
import * as THREE from 'three/webgpu';
import { Fn, attribute, uv, vec3, vec4, float, mix, smoothstep, length, normalize, cross, abs, exp, max, step, pow, positionLocal, cameraPosition, sin, cos, vec2, texture, fract, dot, atan, floor, uniform, normalView, positionViewDirection } from 'three/tsl';
import { quad } from './world.js';
import { U } from './materials.js';
import { Builder, PATTERN as P } from './builder.js';

class Pool {
  constructor(n, names, base = null) {
    this.n = n; this.head = 0; this.arr = {};
    for (const k of names) { this.arr[k] = new Float32Array(n * 4); }
    this.arr[names[0]].fill(-1000);
    if (names[0] === 'aA') for (let i = 0; i < n; i++) this.arr.aA[i * 4 + 3] = -1000;
    this.geo = base || quad(n, Object.fromEntries(names.map((k) => [k, [this.arr[k], 4]])));
    if (base) for (const k of names) base.setAttribute(k, new THREE.InstancedBufferAttribute(this.arr[k], 4));
    for (const k of names) this.geo.attributes[k].setUsage(THREE.DynamicDrawUsage);
  }
  spawn(vals) {
    const i = this.head; this.head = (this.head + 1) % this.n;
    for (const k in vals) { const a = this.arr[k], v = vals[k]; a[i * 4] = v[0]; a[i * 4 + 1] = v[1]; a[i * 4 + 2] = v[2]; a[i * 4 + 3] = v[3]; }
    this.dirty = true;
  }
  flush() { if (!this.dirty) return; this.dirty = false; for (const k in this.arr) this.geo.attributes[k].needsUpdate = true; }
}

const R = (a, b) => a + Math.random() * (b - a);
/** Camera-facing axes at a point, for billboards. */
const facing = (c) => { const toCam = normalize(cameraPosition.sub(c)), right = normalize(cross(vec3(0, 1, 0), toCam)); return { toCam, right, up: cross(toCam, right) }; };
const UP = new THREE.Vector3(0, 1.1, 0), BACK = new THREE.Vector3(0, 0.15, 0.3);
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3();

const clampT = (n) => n.clamp(0, 1), domeGeo = new THREE.IcosahedronGeometry(1, 4);
/** Instanced strip: x -0.5..0.5 across, y 0..1 along. */
function ribbon(count, seg) {
  const g = new THREE.InstancedBufferGeometry(), p = [], u = [], ix = [];
  for (let i = 0; i <= seg; i++) { p.push(-0.5, i / seg, 0, 0.5, i / seg, 0); u.push(0, i / seg, 1, i / seg); if (i < seg) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); g.instanceCount = count; return g;
}

export class Effects {
  constructor(parent, detailTex, uber) {
    this.group = new THREE.Group(); parent.add(this.group);

    // Sparks: streaks aligned with their velocity
    this.sparks = new Pool(560, ['sPos', 'sVel', 'sCol']); // pos+birth, vel+life, colour+size
    const sm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const sp = attribute('sPos', 'vec4'), sv = attribute('sVel', 'vec4'), sc = attribute('sCol', 'vec4');
    const age = U.time.sub(sp.w), life = age.div(sv.w), alive = step(life, 1).mul(step(0, life));
    sm.positionNode = Fn(() => {
      const ember = step(sc.w, 0), pull = mix(float(-7), float(0.9), ember); // a negative size marks an ember: it floats up instead of falling
      const vel = sv.xyz.mul(exp(age.mul(-1.4))).add(vec3(0, 1, 0).mul(pull).mul(age)).toVar();
      const c = sp.xyz.add(sv.xyz.mul(float(1).sub(exp(age.mul(-1.4))).div(1.4))).add(vec3(0, 0.5, 0).mul(pull).mul(age).mul(age)).add(vec3(sin(age.mul(3).add(sp.w.mul(40))), 0, cos(age.mul(2.3).add(sp.w.mul(60)))).mul(ember.mul(0.16))).toVar();
      c.y.assign(max(c.y, 0.03));
      const dir = normalize(vel.add(vec3(0, 0.001, 0))), side = normalize(cross(dir, cameraPosition.sub(c)));
      const size = abs(sc.w), len = length(vel).mul(0.035).add(size.mul(1.5)), w = size.mul(float(1).sub(life.mul(0.7)));
      return c.add(dir.mul(positionLocal.y.mul(len)).add(side.mul(positionLocal.x.mul(w))).mul(alive));
    })();
    sm.colorNode = sc.xyz.mul(smoothstep(0.5, 0, abs(uv().x.sub(0.5)))).mul(smoothstep(0, 0.6, uv().y)).mul(float(1).sub(life)).mul(3);
    sm.colorNode = sm.colorNode.mul(mix(float(1), sin(age.mul(17).add(sp.w.mul(90))).mul(0.4).add(0.7), step(sc.w, 0)));
    const s = new THREE.Mesh(this.sparks.geo, sm); s.frustumCulled = false; s.renderOrder = 12; this.group.add(s);

    // Smoke and dust: soft camera-facing puffs
    this.smoke = new Pool(56, ['sPos', 'sVel', 'sCol']); // colour + start size
    const km = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const spin = sp.w.mul(12.7).add(age.mul(0.5));
    km.positionNode = Fn(() => {
      const c = sp.xyz.add(sv.xyz.mul(float(1).sub(exp(age.mul(-1.6))).div(1.6))).add(vec3(0.25, 0.35, 0).mul(age)).toVar();
      const toCam = normalize(cameraPosition.sub(c)), right = normalize(cross(vec3(0, 1, 0), toCam)), up = cross(toCam, right);
      const size = sc.w.mul(life.mul(2.2).add(0.6)).mul(alive), x = positionLocal.x, y = positionLocal.y;
      return c.add(right.mul(x.mul(cos(spin)).sub(y.mul(sin(spin)))).add(up.mul(x.mul(sin(spin)).add(y.mul(cos(spin))))).mul(size));
    })();
    const puff = texture(detailTex, uv().mul(0.45).add(vec2(fract(sp.w.mul(3.7)), fract(sp.w.mul(1.3))))).x;
    km.colorNode = sc.xyz;
    km.opacityNode = smoothstep(1, 0.1, length(uv().sub(0.5)).mul(2)).mul(smoothstep(0.15, 0.75, puff)).mul(pow(float(1).sub(life), 1.5)).mul(smoothstep(0, 0.06, life)).mul(0.62).mul(alive);
    const k = new THREE.Mesh(this.smoke.geo, km); k.frustumCulled = false; k.renderOrder = 10; this.group.add(k);

    // Flashes (kind 0), shock rings (kind 1) and impact stars (kind 2)
    this.flash = new Pool(32, ['sPos', 'sVel', 'sCol']); // sVel = (kind, flat, turn, life), sCol = colour + size
    const fm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
    fm.positionNode = Fn(() => {
      const c = sp.xyz, toCam = normalize(cameraPosition.sub(c)), right = normalize(cross(vec3(0, 1, 0), toCam)), up = cross(toCam, right);
      const ringK = step(abs(sv.x.sub(1)), 0.5), grow = mix(float(0.75).add(life.mul(0.5)), pow(life, 0.45), ringK), size = sc.w.mul(grow).mul(alive);
      const face = right.mul(positionLocal.x).add(up.mul(positionLocal.y)), flat = vec3(positionLocal.x, 0, positionLocal.y);
      return c.add(mix(face, flat, sv.y).mul(size));
    })();
    fm.colorNode = Fn(() => {
      const q = uv().sub(0.5).mul(2).toVar(), d = length(q).toVar(), fade = float(1).sub(life);
      const glow = pow(smoothstep(1, 0, d), 2.2).mul(1.6).add(exp(abs(q.y).mul(-26)).mul(smoothstep(1, 0, abs(q.x))).mul(0.8));
      const ring = smoothstep(0.1, 0, abs(d.sub(0.86))).add(smoothstep(0.86, 0.3, d).mul(smoothstep(0.2, 0.86, d)).mul(0.14));
      const a = atan(q.y, q.x).add(sv.z), ray = pow(abs(sin(a.mul(3.5))), 26).add(pow(abs(sin(a.mul(5.5).add(1.3))), 40).mul(0.6)), star = ray.mul(smoothstep(life.mul(0.4).add(0.6), 0, d)).mul(0.8).add(exp(d.mul(d).mul(-30)).mul(1.1));
      const isRing = step(abs(sv.x.sub(1)), 0.5), isStar = step(1.5, sv.x);
      return sc.xyz.mul(mix(mix(glow.mul(fade.mul(fade)), ring.mul(fade), isRing), star.mul(fade), isStar)).mul(2);
    })();
    const f = new THREE.Mesh(this.flash.geo, fm); f.frustumCulled = false; f.renderOrder = 13; this.group.add(f);

    // Fireballs: hot gas that cools into lit smoke. Premultiplied, so one sprite both glows and hides what is behind it.
    this.fire = new Pool(64, ['sPos', 'sVel', 'sCol']); // sCol = (size, heat, seed, rise)
    const gm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true });
    gm.positionNode = Fn(() => {
      const c = sp.xyz.add(sv.xyz.mul(float(1).sub(exp(age.mul(-3.2))).div(3.2))).add(vec3(0.2, 1, 0).mul(sc.w).mul(age)).toVar(), { right, up } = facing(c);
      const size = sc.x.mul(float(0.35).add(pow(life, 0.35).mul(0.95))).mul(alive), t = sc.z.mul(6.283).add(age.mul(sc.z.sub(0.5)).mul(1.6)), x = positionLocal.x, y = positionLocal.y;
      return c.add(right.mul(x.mul(cos(t)).sub(y.mul(sin(t)))).add(up.mul(x.mul(sin(t)).add(y.mul(cos(t))))).mul(size));
    })();
    const boil = Fn(() => {
      const q = uv().sub(0.5).mul(2).toVar(), d2 = dot(q, q), off = vec2(sc.z.mul(7.3), sc.z.mul(3.1));
      const n1 = texture(detailTex, uv().mul(0.33).add(off).add(vec2(0, age.mul(-0.05)))).x, n2 = texture(detailTex, uv().mul(0.8).sub(off).add(vec2(age.mul(0.06), 0))).z;
      const n = n1.mul(0.65).add(n2.mul(0.5)).toVar(), body = float(1).sub(d2).add(n.sub(0.55).mul(1.25)).toVar(); // a sphere with a torn edge
      const dens = smoothstep(life.mul(0.75).add(0.06), life.mul(0.75).add(0.5), body).mul(smoothstep(1, 0.72, life)).toVar();
      const heat = clampT(sc.y.mul(float(1).sub(life.mul(2.1))).add(n.sub(0.5).mul(0.9)).mul(body.add(0.35))).toVar();
      const flame = vec3(heat.mul(3.6), heat.mul(heat).mul(1.75), heat.mul(heat).mul(heat).mul(0.75)).mul(smoothstep(0.02, 0.3, heat));
      const lit = q.y.mul(0.35).add(0.65).add(n.sub(0.5)), soot = mix(vec3(0.035, 0.034, 0.036), vec3(0.2, 0.205, 0.215), smoothstep(0.1, 0.9, life)).mul(lit);
      const a = dens.mul(mix(float(0.92), float(0.55), life)).mul(alive);
      return vec4(soot.add(flame).mul(a), a);
    })().toVar();
    gm.colorNode = boil.rgb; gm.opacityNode = boil.a;
    const g = new THREE.Mesh(this.fire.geo, gm); g.frustumCulled = false; g.renderOrder = 11; this.group.add(g);

    // Lightning: jagged ribbons between two points, re-rolled thirty times a second
    this.arcs = new Pool(24, ['aA', 'aB', 'aC'], ribbon(24, 12)); // start+birth, end+life, colour+width
    const lm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
    const aA = attribute('aA', 'vec4'), aB = attribute('aB', 'vec4'), aC = attribute('aC', 'vec4'), aAge = U.time.sub(aA.w).div(aB.w), aOn = step(0, aAge).mul(step(aAge, 1));
    lm.positionNode = Fn(() => {
      const t = positionLocal.y, axis = aB.xyz.sub(aA.xyz).toVar(), len = length(axis), k = floor(U.time.mul(30)).add(aA.w.mul(97)).toVar();
      const jig = (f, o) => sin(t.mul(f).add(k.mul(o))).add(sin(t.mul(f * 2.3).sub(k.mul(o * 1.7))).mul(0.6));
      const c = aA.xyz.add(axis.mul(t)).add(vec3(jig(13, 2.1), jig(17, 3.7), jig(15, 5.3)).mul(sin(t.mul(Math.PI))).mul(len.mul(0.09).add(0.03))).toVar();
      return c.add(normalize(cross(axis, cameraPosition.sub(c))).mul(positionLocal.x.mul(aC.w)).mul(aOn));
    })();
    const across = abs(uv().x.sub(0.5)).mul(2), flick = sin(U.time.mul(90).add(aA.w.mul(50))).mul(0.3).add(0.8);
    lm.colorNode = aC.xyz.mul(exp(across.mul(-3.5))).mul(2.2).add(vec3(1.6).mul(smoothstep(0.24, 0.05, across))).mul(float(1).sub(aAge)).mul(flick);
    const l = new THREE.Mesh(this.arcs.geo, lm); l.frustumCulled = false; l.renderOrder = 14; this.group.add(l);

    // Scorch marks: burnt ground whose cracks keep glowing for a while
    this.scorch = new Pool(10, ['sPos', 'sVel']); // sVel = (size, turn, heat, life)
    const bm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    bm.positionNode = sp.xyz.add(vec3(positionLocal.x.mul(cos(sv.y)).sub(positionLocal.y.mul(sin(sv.y))), 0, positionLocal.x.mul(sin(sv.y)).add(positionLocal.y.mul(cos(sv.y)))).mul(sv.x).mul(alive));
    const burnt = Fn(() => {
      const q = uv().sub(0.5).mul(2).toVar(), n = texture(detailTex, uv().mul(0.55).add(vec2(sv.y, sv.y.mul(1.7)))).toVar(), d = length(q).add(n.x.sub(0.5).mul(0.7));
      const a = smoothstep(0.95, 0.35, d).mul(0.85).mul(smoothstep(1, 0.8, life)).mul(smoothstep(1, 0.9, length(q))), vein = smoothstep(0.16, 0, abs(n.z.sub(0.5))).mul(smoothstep(0.75, 0.1, d)).mul(exp(age.mul(-0.55))).mul(sv.z);
      return vec4(vec3(0.008, 0.007, 0.007).mul(a).add(vec3(2.4, 0.5, 0.06).mul(vein).mul(alive)), a.mul(alive));
    })().toVar();
    bm.colorNode = burnt.rgb; bm.opacityNode = burnt.a;
    const bq = new THREE.Mesh(this.scorch.geo, bm); bq.frustumCulled = false; bq.renderOrder = -8; this.group.add(bq);

    // Shock domes: thin shells of pushed air
    this.domes = Array.from({ length: 3 }, () => {
      const k = uniform(0), col = uniform(new THREE.Vector3()), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), rim = float(1).sub(abs(dot(normalView, positionViewDirection)));
      m.colorNode = col.mul(pow(rim, 7).mul(0.55).add(pow(rim, 2.5).mul(0.035))).mul(k); const mesh = new THREE.Mesh(domeGeo, m); mesh.visible = false; mesh.renderOrder = 13; this.group.add(mesh); return { mesh, k, col, t: 1, life: 1, size: 1 };
    });
    this.light = { p: new THREE.Vector3(), power: 0, rate: 6 };

    // Debris: torn panels, instanced
    const b = new Builder();
    b.box([0.5, 0.05, 0.34], [0, 0, 0], { color: 0xffffff, pattern: P.PAINT, rough: 0.35, bevel: 0.01 });
    b.box([0.12, 0.09, 0.4], [0.12, 0.05, 0.02], { color: 0x222428, rough: 0.6, metal: 0.6, bevel: 0.01 });
    b.cyl(0.05, 0.4, [-0.16, 0.05, 0], { color: 0x80868c, rough: 0.35, metal: 0.9, seg: 6, rot: [Math.PI / 2, 0, 0] });
    this.nDebris = 36;
    const dg = b.build();
    this.debrisCol = new THREE.InstancedBufferAttribute(new Float32Array(this.nDebris * 4), 4);
    dg.setAttribute('iColor', this.debrisCol);
    this.debrisMesh = new THREE.InstancedMesh(dg, uber, this.nDebris); this.debrisMesh.frustumCulled = false;
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debris = Array.from({ length: this.nDebris }, () => ({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), axis: new THREE.Vector3(1, 0, 0), spin: 0, quat: new THREE.Quaternion(), life: 0, scale: 1 }));
    this.debrisHead = 0;
    this.group.add(this.debrisMesh);
    this.updateDebris(0);
  }

  spark(p, n, { color = [1, 0.62, 0.2], speed = 7, dir = null, spread = 1, size = 0.03, life = 0.6 } = {}) {
    for (let i = 0; i < n; i++) {
      _v.set(R(-1, 1), R(-0.4, 1), R(-1, 1)).normalize().multiplyScalar(spread); if (dir) _v.add(dir); _v.multiplyScalar(speed * R(0.35, 1.15));
      this.sparks.spawn({ sPos: [p.x, p.y, p.z, U.time.value], sVel: [_v.x, _v.y, _v.z, life * R(0.5, 1.3)], sCol: [...color, size * R(0.7, 1.4)] });
    }
  }
  puff(p, n, { color = [0.16, 0.17, 0.18], speed = 1.6, size = 1, life = 1.6 } = {}) {
    for (let i = 0; i < n; i++) this.smoke.spawn({ sPos: [p.x + R(-0.3, 0.3), p.y + R(-0.2, 0.3), p.z + R(-0.3, 0.3), U.time.value + R(0, 0.02)], sVel: [R(-1, 1) * speed, R(0, 1) * speed, R(-1, 1) * speed, life * R(0.7, 1.3)], sCol: [...color, size * R(0.7, 1.3)] });
  }
  glow(p, size, color = [1, 0.7, 0.35], life = 0.22) { this.flash.spawn({ sPos: [p.x, p.y, p.z, U.time.value], sVel: [0, 0, 0, life], sCol: [...color, size] }); }
  ring(p, size, color = [1, 0.7, 0.35], life = 0.5, flat = false) { this.flash.spawn({ sPos: [p.x, p.y, p.z, U.time.value], sVel: [1, flat ? 1 : 0, 0, life], sCol: [...color, size] }); }

  shatter(p, n, color, vel = null, scale = 1) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const k = this.debrisHead; this.debrisHead = (k + 1) % this.nDebris; const d = this.debris[k];
      d.pos.copy(p).add(_v.set(R(-0.6, 0.6), R(-0.4, 0.6), R(-0.6, 0.6)));
      d.vel.set(R(-5, 5), R(2, 8), R(-4, 4)); if (vel) d.vel.addScaledVector(vel, 0.35);
      d.axis.set(R(-1, 1), R(-1, 1), R(-1, 1)).normalize(); d.spin = R(4, 16); d.life = R(2.2, 3.6); d.scale = scale * R(0.6, 1.8);
      this.debrisCol.setXYZW(k, c.r, c.g, c.b, 0);
    }
    this.debrisCol.needsUpdate = true;
  }

  star(p, size, color = [1, 0.8, 0.5], life = 0.2) { this.flash.spawn({ sPos: [p.x, p.y, p.z, U.time.value], sVel: [2, 0, R(0, 6.28), life], sCol: [...color, size] }); }
  fireball(p, n, { size = 1.6, heat = 1, speed = 3, life = 1.1, rise = 0.9, spread = 0.35 } = {}) {
    for (let i = 0; i < n; i++) { _v.set(R(-1, 1), R(-0.5, 1), R(-1, 1)).normalize(); const k = R(0.3, 1); this.fire.spawn({ sPos: [p.x + _v.x * spread * size * k, p.y + _v.y * spread * size * k, p.z + _v.z * spread * size * k, U.time.value + R(0, 0.05)], sVel: [_v.x * speed * k, _v.y * speed * k + 0.5, _v.z * speed * k, life * R(0.75, 1.3)], sCol: [size * R(0.7, 1.25), heat * R(0.8, 1.15), Math.random(), rise] }); }
  }
  embers(p, n, { size = 0.02, speed = 2, life = 2.4, color = [1, 0.42, 0.08], spread = 0.5 } = {}) {
    for (let i = 0; i < n; i++) this.sparks.spawn({ sPos: [p.x + R(-spread, spread), p.y + R(-spread, spread), p.z + R(-spread, spread), U.time.value], sVel: [R(-1, 1) * speed, R(0, 1.2) * speed, R(-1, 1) * speed, life * R(0.5, 1.3)], sCol: [...color, -size * R(0.6, 1.4)] });
  }
  arc(a, b, { color = [0.35, 0.75, 1], width = 0.09, life = 0.16 } = {}) { this.arcs.spawn({ aA: [a.x, a.y, a.z, U.time.value], aB: [b.x, b.y, b.z, life], aC: [...color, width] }); }
  /** Short arcs crawling over something roughly `r` metres across. */
  crackle(p, r, n = 2, o = {}) { for (let i = 0; i < n; i++) { const a = _v.set(R(-1, 1), R(-1, 1), R(-0.2, 1)).normalize().multiplyScalar(r).add(p).clone(), b = _v.set(R(-1, 1), R(-1, 1), R(-0.2, 1)).normalize().multiplyScalar(r).add(p); this.arc(a, b, { width: 0.06, ...o }); } }
  burn(p, size, heat = 1, life = 16) { this.scorch.spawn({ sPos: [p.x, 0.022 + Math.random() * 0.006, p.z, U.time.value], sVel: [size, R(0, 6.28), heat, life] }); }
  dome(p, size, color = [1, 0.7, 0.4], life = 0.35) { const d = this.domes.reduce((a, b) => (b.t / b.life > a.t / a.life ? b : a)); d.t = 0; d.life = life; d.size = size; d.col.value.set(...color); d.mesh.position.copy(p); }
  /** Lights the whole scene from a point for a moment. A weaker flash never cuts a stronger one short. */
  flashLight(p, color, power, life = 0.25) { const L = this.light, c = U.fxCol[0].value; if (power < L.power * 0.8) return; L.p.copy(p); L.power = power; L.rate = 3.2 / life; L.color = color; c.set(...color).multiplyScalar(power); U.fxPos[0].value.copy(p); }
  /** Water thrown up from the wet ground. */
  splash(p, k = 1) { this.ring(_v.set(p.x, 0.05, p.z).clone(), 2.6 * k, [0.16, 0.19, 0.22], 0.45, true); this.spark(_v.set(p.x, 0.1, p.z).clone(), Math.round(9 * k), { color: [0.3, 0.36, 0.42], speed: 3.4 * k, dir: UP, size: 0.026, life: 0.5 }); }

  /** Metal on metal. k: 0.3 (light) .. 1.3 (crushing) */
  hit(p, k, color = [1, 0.72, 0.36]) {
    this.star(p, 1.1 + 1.7 * k, color, 0.12 + 0.08 * k); this.glow(p, 0.7 + 0.8 * k, color, 0.12); this.spark(p, Math.round(16 + 30 * k), { speed: 5 + 7 * k, dir: BACK, color }); this.flashLight(p, color, 1.2 + 2.6 * k, 0.16 + 0.12 * k);
    if (k > 0.75) { this.embers(p, Math.round(10 * k), { speed: 2.6 }); this.fireball(p, 2, { size: 0.55 * k, heat: 0.75, life: 0.4, speed: 2 }); }
  }
  /** Energy burst: blue shots, returned orbs, parries. */
  burst(p, k, color = [0.35, 0.8, 1]) {
    this.star(p, 3 * k, color, 0.22); this.glow(p, 1.8 * k, color, 0.24); this.dome(p, 1.9 * k, color, 0.34); this.ring(p, 2.8 * k, color.map((c) => c * 0.6), 0.36); this.spark(p, Math.round(34 * k), { color, speed: 10 }); this.crackle(p, 0.9 * k, 5, { color, life: 0.26 }); this.flashLight(p, color, 4.2 * k, 0.32);
  }

  explosion(p, size = 1, color) {
    this.flashLight(p, [1, 0.5, 0.18], 11 * size, 0.6); this.star(p, 5.5 * size, [1, 0.7, 0.4], 0.15); this.glow(p, 4.6 * size, [0.7, 0.32, 0.09], 0.26); this.dome(p, 4.6 * size, [1, 0.72, 0.45], 0.34);
    this.fireball(p, Math.round(5 * size) + 2, { size: 2.3 * size, heat: 1.25, speed: 5 * size, life: 0.85, rise: 1.2 }); this.fireball(p, Math.round(6 * size) + 1, { size: 2.9 * size, heat: 0.85, speed: 3.4 * size, life: 1.9, rise: 1.5, spread: 0.5 });
    const floor = _v.set(p.x, 0.06, p.z).clone(); this.ring(floor, 10 * size, [0.5, 0.42, 0.34], 0.6, true); if (p.y < 4 + size) { this.burn(p, 3.6 * size, 1); this.splash(p, 2.2 * size); }
    this.spark(p, Math.round(56 * size), { speed: 14, size: 0.05, life: 0.95 }); this.embers(p, Math.round(26 * size), { speed: 4.5, life: 3, spread: size });
    this.puff(p, Math.round(4 * size), { size: 2.6 * size, speed: 2.2, life: 2.8, color: [0.1, 0.1, 0.105] });
    if (color !== undefined) this.shatter(p, Math.round(14 * size), color);
  }

  updateDebris(dt) {
    for (let i = 0; i < this.nDebris; i++) {
      const d = this.debris[i];
      if (d.life > 0) {
        d.life -= dt; d.vel.y -= 9.8 * dt; d.pos.addScaledVector(d.vel, dt);
        if (d.pos.y < 0.06 && d.vel.y < 0) { d.pos.y = 0.06; d.vel.y *= -0.35; d.vel.x *= 0.6; d.vel.z *= 0.6; d.spin *= 0.4; }
        d.quat.premultiply(_q.setFromAxisAngle(d.axis, d.spin * dt)).normalize();
      }
      const s = d.life > 0 ? d.scale * Math.min(1, d.life * 2) : 0;
      this.debrisMesh.setMatrixAt(i, _m.compose(d.pos, d.quat, _s.setScalar(s)));
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
  }
  update(dt) {
    this.updateDebris(dt); for (const p of [this.sparks, this.smoke, this.flash, this.fire, this.arcs, this.scorch]) p.flush();
    for (const d of this.domes) { d.t += dt; const k = d.t / d.life; d.mesh.visible = k < 1; if (k < 1) { d.mesh.scale.setScalar(d.size * (0.25 + 0.75 * (1 - (1 - k) ** 3))); d.k.value = (1 - k) ** 1.6; } }
    const L = this.light; if (L.power > 0) { L.power = L.power < 0.03 ? 0 : L.power * Math.exp(-L.rate * dt); U.fxCol[0].value.set(...L.color).multiplyScalar(L.power); }
  }
}
