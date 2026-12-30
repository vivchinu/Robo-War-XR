// Sparks, smoke, flashes and debris. Motion is computed in the vertex shader; the CPU only writes new spawns.
import * as THREE from 'three/webgpu';
import { Fn, attribute, uniform, uv, vec3, vec4, float, mix, smoothstep, length, normalize, cross, abs, exp, max, step, pow, positionLocal, cameraPosition, sin, cos, vec2, texture, fract } from 'three/tsl';
import { quad } from './world.js';
import { U } from './materials.js';
import { Builder, PATTERN as P } from './builder.js';

class Pool {
  constructor(n, names) {
    this.n = n; this.head = 0; this.arr = {};
    for (const k of names) { this.arr[k] = new Float32Array(n * 4); }
    this.arr[names[0]].fill(-1000);
    this.geo = quad(n, Object.fromEntries(names.map((k) => [k, [this.arr[k], 4]])));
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
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3();

export class Effects {
  constructor(parent, detailTex, uber) {
    this.group = new THREE.Group(); parent.add(this.group);

    // Sparks: streaks aligned with their velocity
    this.sparks = new Pool(420, ['sPos', 'sVel', 'sCol']); // pos+birth, vel+life, colour+size
    const sm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const sp = attribute('sPos', 'vec4'), sv = attribute('sVel', 'vec4'), sc = attribute('sCol', 'vec4');
    const age = U.time.sub(sp.w), life = age.div(sv.w), alive = step(life, 1).mul(step(0, life));
    sm.positionNode = Fn(() => {
      const vel = sv.xyz.mul(exp(age.mul(-1.4))).add(vec3(0, -7, 0).mul(age)).toVar();
      const c = sp.xyz.add(sv.xyz.mul(float(1).sub(exp(age.mul(-1.4))).div(1.4))).add(vec3(0, -3.5, 0).mul(age).mul(age)).toVar();
      c.y.assign(max(c.y, 0.03));
      const dir = normalize(vel.add(vec3(0, 0.001, 0))), side = normalize(cross(dir, cameraPosition.sub(c)));
      const len = length(vel).mul(0.035).add(sc.w.mul(1.5)), w = sc.w.mul(float(1).sub(life.mul(0.7)));
      return c.add(dir.mul(positionLocal.y.mul(len)).add(side.mul(positionLocal.x.mul(w))).mul(alive));
    })();
    sm.colorNode = sc.xyz.mul(smoothstep(0.5, 0, abs(uv().x.sub(0.5)))).mul(smoothstep(0, 0.6, uv().y)).mul(float(1).sub(life)).mul(3);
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

    // Flashes (kind 0) and shock rings (kind 1)
    this.flash = new Pool(24, ['sPos', 'sVel', 'sCol']); // sVel = (kind, flat, -, life), sCol = colour + size
    const fm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
    fm.positionNode = Fn(() => {
      const c = sp.xyz, toCam = normalize(cameraPosition.sub(c)), right = normalize(cross(vec3(0, 1, 0), toCam)), up = cross(toCam, right);
      const grow = mix(float(0.75).add(life.mul(0.5)), pow(life, 0.45), sv.x), size = sc.w.mul(grow).mul(alive);
      const face = right.mul(positionLocal.x).add(up.mul(positionLocal.y)), flat = vec3(positionLocal.x, 0, positionLocal.y);
      return c.add(mix(face, flat, sv.y).mul(size));
    })();
    fm.colorNode = Fn(() => {
      const q = uv().sub(0.5).mul(2).toVar(), d = length(q).toVar(), fade = float(1).sub(life);
      const glow = pow(smoothstep(1, 0, d), 2.2).mul(1.6).add(exp(abs(q.y).mul(-26)).mul(smoothstep(1, 0, abs(q.x))).mul(0.8));
      const ring = smoothstep(0.1, 0, abs(d.sub(0.86))).add(smoothstep(0.86, 0.3, d).mul(smoothstep(0.2, 0.86, d)).mul(0.14));
      return sc.xyz.mul(mix(glow.mul(fade.mul(fade)), ring.mul(fade), sv.x)).mul(2);
    })();
    const f = new THREE.Mesh(this.flash.geo, fm); f.frustumCulled = false; f.renderOrder = 13; this.group.add(f);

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

  explosion(p, size = 1, color) {
    this.glow(p, 7 * size, [1, 0.55, 0.18], 0.35); this.glow(p, 3.4 * size, [1, 0.95, 0.8], 0.16);
    this.ring(p, 7 * size, [1, 0.6, 0.25], 0.45);
    this.ring(_v.set(p.x, 0.06, p.z).clone(), 9 * size, [0.5, 0.42, 0.34], 0.6, true);
    this.spark(p, Math.round(60 * size), { speed: 13, size: 0.05, life: 0.9 });
    this.puff(p, Math.round(8 * size), { size: 2.2 * size, speed: 3, life: 2 });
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
  update(dt) { this.updateDebris(dt); this.sparks.flush(); this.smoke.flush(); this.flash.flush(); }
}
