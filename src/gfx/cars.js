// Throwable cars: two merged models drawn with instancing, plus light-weight rigid-body motion.
import * as THREE from 'three/webgpu';
import { Builder, PATTERN as P, cyl } from './builder.js';

const PAINT = { color: 0xffffff, pattern: P.PAINT, rough: 0.26, metal: 0.15 };
const GLASS = { color: 0x0b1218, rough: 0.06, metal: 0.5 }, TRIM = { color: 0x101113, rough: 0.6, metal: 0.3 };
const CHROME = { color: 0xb9bec2, rough: 0.2, metal: 0.95 }, HEAD = { color: 0xfff0cf, emissive: 0.9 }, TAIL = { color: 0xff1a0c, emissive: 0.5 }, AMBER = { color: 0xffa21a, emissive: 0.35 };

function extrude(points, width, bevel) {
  const s = new THREE.Shape();
  for (const p of points) {
    if (p.length === 2) s.curves.length || s.currentPoint.lengthSq() ? s.lineTo(...p) : s.moveTo(...p);
    else s.absarc(p[0], p[1], p[2], Math.PI, 0, true);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 7, steps: 1 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(Math.PI / 2); // length runs along Z, nose toward -Z
  return g;
}

function wheels(b, r, x, zs) {
  for (const z of zs) for (const s of [-1, 1]) {
    b.add(cyl(r, 0.24, 18, { bevel: 0.04 }), { color: 0x0c0c0d, rough: 0.9, metal: 0, pos: [s * x, r, z], rot: [0, 0, Math.PI / 2] });
    b.add(cyl(r * 0.66, 0.255, 16, { bevel: 0.02 }), { color: 0x8d8a80, rough: 0.35, metal: 0.8, pos: [s * x, r, z], rot: [0, 0, Math.PI / 2] });
    b.add(cyl(r * 0.5, 0.262, 10, { bevel: 0.01 }), { ...TRIM, pos: [s * x, r, z], rot: [0, 0, Math.PI / 2] });
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; b.box([0.27, 0.05, r * 0.62], [s * x, r + Math.sin(a) * r * 0.32, z + Math.cos(a) * r * 0.32], { color: 0xa8a59a, rough: 0.3, metal: 0.85, rot: [-a, 0, 0], bevel: 0.005 }); }
  }
}

function coupe() {
  const b = new Builder(), W = 1.82;
  b.add(extrude([[-2.08, 0.27], [-1.36, 0.27, 0.42], [1.36, 0.27, 0.42], [2.12, 0.3], [2.18, 0.55], [2.1, 0.74], [0.72, 0.88], [-1.55, 0.95], [-2.12, 0.93], [-2.18, 0.6]], W, 0.07), PAINT);
  b.box([W - 0.3, 0.3, 3.7], [0, 0.36, 0], TRIM);
  b.add(extrude([[0.86, 0.86], [0.2, 1.29], [-0.95, 1.32], [-1.72, 0.92]], 1.46, 0.09), GLASS);
  b.box([1.3, 0.06, 1.16], [0, 1.335, 0.38], { ...PAINT, bevel: 0.025 });
  for (const s of [-1, 1]) {
    b.beam([s * 0.72, 0.88, -0.84], [s * 0.64, 1.31, -0.2], 0.07, { ...PAINT });
    b.beam([s * 0.72, 0.92, 1.66], [s * 0.64, 1.32, 0.95], 0.13, { ...PAINT });
    b.beam([s * 0.735, 0.9, 0.42], [s * 0.655, 1.32, 0.42], 0.07, { ...TRIM });
    b.box([0.13, 0.12, 0.2], [s * 0.98, 0.98, -0.5], PAINT);
    b.box([0.03, 0.05, 2.0], [s * (W / 2 + 0.01), 0.5, 0], TRIM);
    b.box([0.03, 0.03, 0.18], [s * (W / 2 + 0.005), 0.76, 0.2], CHROME);
    for (const x of [0.42, 0.68]) { b.add(cyl(0.115, 0.06, 14), { ...CHROME, pos: [s * x, 0.6, -2.25], rot: [Math.PI / 2, 0, 0] }); b.add(cyl(0.092, 0.075, 14), { ...HEAD, pos: [s * x, 0.6, -2.262], rot: [Math.PI / 2, 0, 0] }); }
    b.box([0.28, 0.09, 0.05], [s * 0.62, 0.38, -2.27], AMBER);
    b.box([0.46, 0.14, 0.05], [s * 0.6, 0.72, 2.24], TAIL);
    b.box([0.2, 0.012, 1.3], [s * 0.17, 0.835, -1.38], { color: 0xf1ead8, rough: 0.4, metal: 0, rot: [-0.1, 0, 0], bevel: 0 });
  }
  b.box([1.56, 0.26, 0.05], [0, 0.6, -2.225], { ...TRIM, pattern: P.VENT });
  b.box([1.86, 0.13, 0.2], [0, 0.37, -2.21], { ...TRIM, bevel: 0.03 });
  b.box([1.86, 0.15, 0.2], [0, 0.45, 2.2], { ...TRIM, bevel: 0.03 });
  b.box([1.5, 0.05, 0.3], [0, 1.08, 2.02], PAINT);
  for (const s of [-1, 1]) b.box([0.05, 0.16, 0.2], [s * 0.6, 0.99, 2.02], TRIM);
  wheels(b, 0.35, 0.8, [-1.36, 1.36]);
  return b.build();
}

function pickup() {
  const b = new Builder(), W = 1.92;
  b.add(extrude([[-2.3, 0.4], [-1.45, 0.4, 0.47], [1.5, 0.4, 0.47], [2.28, 0.42], [2.32, 0.7], [2.28, 1.04], [1.05, 1.12], [-0.42, 1.14], [-2.3, 1.12]], W, 0.06), PAINT);
  b.box([1.5, 0.34, 4.0], [0, 0.5, 0], TRIM);
  b.add(extrude([[1.14, 1.1], [0.72, 1.7], [-0.3, 1.72], [-0.46, 1.12]], 1.6, 0.08), GLASS);
  b.box([1.48, 0.07, 1.0], [0, 1.745, -0.2], { ...PAINT, bevel: 0.03 });
  b.box([1.56, 0.03, 1.64], [0, 1.115, 1.42], { ...TRIM, pattern: P.VENT });
  for (const s of [-1, 1]) {
    b.beam([s * 0.78, 1.12, -1.1], [s * 0.72, 1.72, -0.7], 0.08, PAINT);
    b.beam([s * 0.78, 1.14, 0.42], [s * 0.72, 1.72, 0.27], 0.14, PAINT);
    b.box([0.11, 0.2, 1.78], [s * 0.88, 1.22, 1.4], PAINT);
    b.box([0.12, 0.2, 0.16], [s * 1.04, 1.24, -0.78], TRIM);
    b.box([0.3, 0.2, 0.06], [s * 0.7, 0.86, -2.37], HEAD);
    b.box([0.1, 0.1, 0.06], [s * 0.9, 0.66, -2.37], AMBER);
    b.box([0.14, 0.3, 0.05], [s * 0.86, 0.9, 2.36], TAIL);
  }
  b.box([1.72, 0.18, 0.09], [0, 1.22, 2.24], PAINT);
  b.box([1.0, 0.24, 0.05], [0, 0.86, -2.365], { ...TRIM, pattern: P.VENT });
  b.box([1.98, 0.2, 0.22], [0, 0.54, -2.36], { ...CHROME, bevel: 0.04 });
  b.box([1.94, 0.16, 0.18], [0, 0.56, 2.38], { ...CHROME, bevel: 0.03 });
  for (let i = 0; i < 4; i++) b.box([0.16, 0.07, 0.06], [-0.45 + i * 0.3, 1.84, -0.64], HEAD);
  b.box([1.3, 0.05, 0.1], [0, 1.81, -0.6], TRIM);
  wheels(b, 0.42, 0.84, [-1.5, 1.45]);
  return b.build();
}

const COLORS = [0xb3150e, 0x1f8f86, 0xe59a10, 0x2b3f9e, 0xd9dcd8, 0x8d1212, 0x3f6b2a, 0x2aa19a];
// Parking spots either side of the fighting lane: [x, z, yaw, type]
export const SPOTS = [
  [-5.6, -7.2, 0.5, 0], [5.8, -7.6, -0.6, 1], [-7.6, -12.4, 1.25, 1], [7.9, -12.8, -1.1, 0],
  [-4.9, -17.2, 0.15, 0], [5.3, -18.4, -2.6, 0], [-10.8, -8.6, 2.2, 0], [11.2, -9.0, 0.9, 1],
];
const REST_Y = 0, _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _k = new THREE.Vector3(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color(), _e = new THREE.Euler();
export const CAR_CENTER = 0.7;

export class CarSystem {
  constructor(material, mirrorMaterial) {
    this.group = new THREE.Group();
    this.cars = [];
    this.onLand = null;
    this.meshes = [coupe(), pickup()].map((geo, type) => {
      const n = SPOTS.filter((s) => s[3] === type).length;
      const col = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
      col.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('iColor', col);
      const real = new THREE.InstancedMesh(geo, material, n), mirror = new THREE.InstancedMesh(geo, mirrorMaterial, n);
      real.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mirror.instanceMatrix = real.instanceMatrix;
      mirror.scale.y = -1; mirror.renderOrder = -20;
      real.frustumCulled = mirror.frustumCulled = false;
      this.group.add(real, mirror);
      return { real, mirror, col, next: 0, triangles: geo.index.count / 3 };
    });
    SPOTS.forEach(([x, z, yaw, type], i) => {
      const mesh = this.meshes[type];
      this.cars.push({
        id: i, type, slot: mesh.next++, spot: new THREE.Vector3(x, REST_Y, z), yaw, color: COLORS[i % COLORS.length],
        pos: new THREE.Vector3(x, REST_Y, z), quat: new THREE.Quaternion().setFromEuler(_e.set(0, yaw, 0)), vel: new THREE.Vector3(), ang: new THREE.Vector3(),
        state: 'rest', glow: 0, timer: 0, scale: 1, thrown: false,
      });
    });
    this.flush();
  }

  center(car, out) { return out.set(0, CAR_CENTER, 0).applyQuaternion(car.quat).add(car.pos); }
  setCenter(car, c) { car.pos.copy(c).sub(_v.set(0, CAR_CENTER, 0).applyQuaternion(car.quat)); }

  resetAll() {
    for (const c of this.cars) { c.state = 'rest'; c.pos.copy(c.spot); c.quat.setFromEuler(_e.set(0, c.yaw, 0)); c.vel.set(0, 0, 0); c.ang.set(0, 0, 0); c.glow = 0; c.scale = 1; c.thrown = false; }
  }
  destroy(car, respawn = 9) { car.state = 'gone'; car.timer = respawn; car.scale = 0; car.glow = 0; car.thrown = false; }
  launch(car, velocity, spin) { car.state = 'flying'; car.vel.copy(velocity); car.ang.copy(spin); car.thrown = true; car.glow = 0; car.timer = 0; }

  /** Best grab candidate near the ray from the pilot's eye through the robot hand. */
  pick(eye, dir, maxDist = 17, minCos = 0.955) {
    let best = null, score = minCos;
    for (const c of this.cars) {
      if (c.state !== 'rest') continue;
      this.center(c, _v).sub(eye);
      const d = _v.length();
      if (d > maxDist) continue;
      const cos = _v.dot(dir) / d + 0.012 * (1 - d / maxDist);
      if (cos > score) { score = cos; best = c; }
    }
    return best;
  }

  update(dt) {
    for (const c of this.cars) {
      if (c.state === 'gone') {
        if ((c.timer -= dt) <= 0) { // a crane drops in a replacement
          c.state = 'flying'; c.thrown = false; c.scale = 1; c.pos.copy(c.spot); c.pos.y = 13; c.quat.setFromEuler(_e.set(0, c.yaw, 0)); c.vel.set(0, -1, 0); c.ang.set(0, 0, 0);
        }
      } else if (c.state === 'flying') {
        c.vel.y -= 9.8 * dt;
        c.pos.addScaledVector(c.vel, dt);
        const w = c.ang.length();
        if (w > 1e-4) { // spin about the centre of mass, not the wheels
          this.center(c, _k);
          c.quat.premultiply(_q.setFromAxisAngle(_v.copy(c.ang).divideScalar(w), w * dt)).normalize();
          this.setCenter(c, _k);
        }
        // Lowest point of a rotated box against the ground
        const up = _v.set(0, 1, 0).applyQuaternion(c.quat).y, cy = this.center(c, _v).y;
        const support = CAR_CENTER * Math.abs(up) + 0.92 * Math.sqrt(Math.max(0, 1 - up * up));
        if (cy < support && c.vel.y < 0) {
          const hit = -c.vel.y;
          c.pos.y += support - cy;
          c.vel.y = hit > 2 ? hit * 0.28 : 0; c.vel.x *= 0.62; c.vel.z *= 0.62; c.ang.multiplyScalar(0.45);
          if (hit > 2 && this.onLand) this.onLand(c, hit);
          if (hit <= 2 && Math.hypot(c.vel.x, c.vel.z) < 1.2) {
            if (up > 0.9) { c.state = 'rest'; c.pos.y = REST_Y; _e.setFromQuaternion(c.quat, 'YXZ'); c.quat.setFromEuler(_e.set(0, _e.y, 0, 'XYZ')); c.thrown = false; } else this.destroy(c, 4);
          }
        }
        c.timer += c.thrown ? dt : 0;
        if (c.pos.z < -70 || c.timer > 7) this.destroy(c, 5);
      }
    }
    this.flush();
  }

  flush() {
    for (const c of this.cars) {
      const M = this.meshes[c.type];
      M.real.setMatrixAt(c.slot, _m.compose(c.pos, c.quat, _s.setScalar(c.scale)));
      _c.set(c.color);
      M.col.setXYZW(c.slot, _c.r, _c.g, _c.b, c.glow);
    }
    for (const M of this.meshes) { M.real.instanceMatrix.needsUpdate = true; M.col.needsUpdate = true; }
  }
}
