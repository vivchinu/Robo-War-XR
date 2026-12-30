// Builds hard-surface models from code and merges everything into one geometry (= one draw call per model).
// Vertex layout: position, normal, uv (box-projected, metres), color (linear rgb + ambient occlusion), aMat (roughness, metalness, emissive, pattern).
import * as THREE from 'three';

export const PATTERN = { NONE: 0, HAZARD: 1, VENT: 2, PANEL: 3, CORRUGATED: 4, WINDOWS: 5, EYE: 6, PAINT: 9 };

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _nm = new THREE.Matrix3();
const _c = new THREE.Color();

export function mat4(pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...pos),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
    new THREE.Vector3(...scale));
}

/** Any 8-corner block with chamfered edges. 24 shared vertices; face normals bleed over the bevels for crisp highlights. */
export function hexa(corners, bevel) {
  const P = corners.map((c) => new THREE.Vector3(...c));
  const center = P.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / 8);
  const pos = [], nor = [], idx = [], id = {};
  const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  for (let axis = 0; axis < 3; axis++) {
    const A = 1 << axis, U = 1 << ((axis + 1) % 3), V = 1 << ((axis + 2) % 3);
    for (let s = 0; s < 2; s++) {
      const o = s ? A : 0, f = [o, o | U, o | U | V, o | V];
      a.subVectors(P[f[2]], P[f[0]]); b.subVectors(P[f[3]], P[f[1]]);
      n.crossVectors(a, b).normalize();
      if (n.dot(a.subVectors(P[f[0]], center)) < 0) n.negate();
      for (const c of f) {
        const v = P[c].clone();
        const eu = new THREE.Vector3().subVectors(P[c ^ U], P[c]), ev = new THREE.Vector3().subVectors(P[c ^ V], P[c]);
        const lu = eu.length(), lv = ev.length();
        v.addScaledVector(eu, Math.min(bevel, lu * 0.45) / (lu || 1)).addScaledVector(ev, Math.min(bevel, lv * 0.45) / (lv || 1));
        id[c + ':' + axis] = pos.length / 3;
        pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z);
      }
    }
  }
  const p = (i, t) => t.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const t0 = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3();
  const tri = (i, j, k) => {
    p(i, t0); p(j, t1); p(k, t2);
    n.crossVectors(a.subVectors(t1, t0), b.subVectors(t2, t0));
    t0.add(t1).add(t2).multiplyScalar(1 / 3).sub(center);
    n.dot(t0) >= 0 ? idx.push(i, j, k) : idx.push(i, k, j);
  };
  const quad = (i, j, k, l) => { tri(i, j, k); tri(i, k, l); };
  for (let axis = 0; axis < 3; axis++) {
    const A = 1 << axis, U = 1 << ((axis + 1) % 3), V = 1 << ((axis + 2) % 3);
    for (const o of [0, A]) quad(...[o, o | U, o | U | V, o | V].map((c) => id[c + ':' + axis]));
  }
  if (bevel > 0) {
    for (let c = 0; c < 3; c++) { // edges running along axis c
      const ax = (c + 1) % 3, bx = (c + 2) % 3;
      for (const sa of [0, 1 << ax]) for (const sb of [0, 1 << bx]) {
        const lo = sa | sb, hi = lo | (1 << c);
        quad(id[lo + ':' + ax], id[lo + ':' + bx], id[hi + ':' + bx], id[hi + ':' + ax]);
      }
    }
    for (let c = 0; c < 8; c++) tri(id[c + ':0'], id[c + ':1'], id[c + ':2']);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** Box with optional taper: top = [scaleX, scaleZ, offsetX, offsetZ] applied to the +Y end. */
export function box(w, h, d, { bevel = Math.min(w, h, d) * 0.14, top = [1, 1, 0, 0] } = {}) {
  const c = [];
  for (let i = 0; i < 8; i++) {
    const up = i & 2;
    const sx = up ? top[0] : 1, sz = up ? top[1] : 1;
    c.push([(i & 1 ? 0.5 : -0.5) * w * sx + (up ? top[2] || 0 : 0), up ? h / 2 : -h / 2, (i & 4 ? 0.5 : -0.5) * d * sz + (up ? top[3] || 0 : 0)]);
  }
  return hexa(c, bevel);
}

/** Lathe around Y with hard profile edges. profile = [[radius, y], ...] from bottom to top. */
export function lathe(profile, seg = 16, arc = Math.PI * 2) {
  const pos = [], nor = [], idx = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const [r0, y0] = profile[i], [r1, y1] = profile[i + 1];
    const nx = y1 - y0, ny = r0 - r1, l = Math.hypot(nx, ny) || 1, base = pos.length / 3;
    for (let s = 0; s <= seg; s++) {
      const a = (s / seg) * arc, x = Math.sin(a), z = Math.cos(a);
      pos.push(x * r0, y0, z * r0, x * r1, y1, z * r1);
      nor.push((x * nx) / l, ny / l, (z * nx) / l, (x * nx) / l, ny / l, (z * nx) / l);
      if (s < seg) { const k = base + s * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

export function cyl(r, h, seg = 14, { bevel = Math.min(r, h) * 0.15, r2 = r } = {}) {
  const y = h / 2;
  return lathe([[0, -y], [Math.max(0, r - bevel), -y], [r, -y + bevel], [r2, y - bevel], [Math.max(0, r2 - bevel), y], [0, y]], seg);
}

export function sphere(r, seg = 14, rings = 9) { return new THREE.SphereGeometry(r, seg, rings); }

/** Rounded bar along -Z from the origin, used for fingers and hoses. */
export function capsule(r0, r1, len, seg = 10) {
  const p = [[0, r0 * 0.9]];
  for (let i = 1; i <= 3; i++) { const a = (i / 3) * Math.PI / 2; p.push([Math.sin(a) * r0, Math.cos(a) * r0 * 0.9]); }
  for (let i = 0; i <= 3; i++) { const a = (i / 3) * Math.PI / 2; p.push([Math.cos(a) * r1, -len - Math.sin(a) * r1 * 0.9]); }
  p.reverse(); // bottom to top
  const g = lathe(p, seg);
  smoothNormals(g);
  g.rotateX(Math.PI / 2); // +Y -> +Z, so the bar runs along -Z
  return g;
}

/** A coarse copy of a rigid skinned mesh, for drawing it very small: corners that share a bone and a `cell`-sized box become one. */
export function coarse(geo, cell) {
  const P = geo.attributes.position, S = geo.attributes.skinIndex, ix = geo.index.array, seen = new Map(), to = new Uint32Array(P.count), idx = [], done = new Set();
  for (let i = 0; i < P.count; i++) { const k = `${S.getX(i)},${Math.round(P.getX(i) / cell)},${Math.round(P.getY(i) / cell)},${Math.round(P.getZ(i) / cell)}`; if (!seen.has(k)) seen.set(k, i); to[i] = seen.get(k); }
  for (let i = 0; i < ix.length; i += 3) { const a = to[ix[i]], b = to[ix[i + 1]], c = to[ix[i + 2]], k = [a, b, c].sort((x, y) => x - y).join(); if (a !== b && b !== c && a !== c && !done.has(k)) { done.add(k); idx.push(a, b, c); } }
  const out = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(geo.attributes)) out.setAttribute(n, a); out.setIndex(idx); out.computeBoundingSphere(); return out;
}

/** Averages normals where faces meet at less than `angle` degrees. */
export function smoothNormals(g, angle = 180) {
  const pos = g.attributes.position, nor = g.attributes.normal, map = new Map(), limit = Math.cos(THREE.MathUtils.degToRad(angle)), src = nor.array.slice();
  const key = (i) => `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
  for (let i = 0; i < pos.count; i++) { const k = key(i); if (!map.has(k)) map.set(k, []); map.get(k).push(i); }
  for (const same of map.values()) for (const i of same) {
    _n.set(0, 0, 0); for (const j of same) if (src[i * 3] * src[j * 3] + src[i * 3 + 1] * src[j * 3 + 1] + src[i * 3 + 2] * src[j * 3 + 2] >= limit) _n.add(_v.fromArray(src, j * 3));
    _n.normalize(); nor.setXYZ(i, _n.x, _n.y, _n.z);
  }
}

export class Builder {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.mat = []; this.bone = []; this.idx = []; this.stack = [new THREE.Matrix4()]; this.boneId = 0; }

  push(pos, rot, scale) { this.stack.push(this.stack.at(-1).clone().multiply(mat4(pos, rot, scale))); return this; }
  pop() { this.stack.pop(); return this; }
  group(pos, rot, scale, fn) { this.push(pos, rot, scale); fn(this); return this.pop(); }
  setBone(i) { this.boneId = i; return this; }

  /** o: { color, rough, metal, emissive, pattern, pos, rot, scale, uv } */
  add(geom, o = {}) {
    const { color = 0x888888, rough = 0.55, metal = 0.4, emissive = 0, pattern = 0, pos, rot, scale, uv = 1 } = o;
    _m.copy(this.stack.at(-1));
    if (pos || rot || scale) _m.multiply(mat4(pos, rot, typeof scale === 'number' ? [scale, scale, scale] : scale));
    _nm.getNormalMatrix(_m);
    const flip = _m.determinant() < 0;
    const P = geom.attributes.position, N = geom.attributes.normal, base = this.pos.length / 3;
    _c.set(color);
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i); _n.fromBufferAttribute(N, i);
      // Box projection in the part's own space keeps patterns aligned to the part.
      const ax = Math.abs(_n.x), ay = Math.abs(_n.y), az = Math.abs(_n.z);
      const u = ax > ay && ax > az ? _v.z : _v.x, w = ay >= ax && ay >= az ? _v.z : _v.y;
      this.uv.push(u * uv, w * uv);
      _v.applyMatrix4(_m); _n.applyMatrix3(_nm).normalize();
      this.pos.push(_v.x, _v.y, _v.z); this.nor.push(_n.x, _n.y, _n.z);
      this.col.push(_c.r, _c.g, _c.b, 1); this.mat.push(rough, metal, emissive, pattern);
      this.bone.push(this.boneId);
    }
    const I = geom.index, n = I ? I.count : P.count, at = (k) => base + (I ? I.getX(k) : k);
    for (let i = 0; i < n; i += 3) flip ? this.idx.push(at(i), at(i + 2), at(i + 1)) : this.idx.push(at(i), at(i + 1), at(i + 2));
    return this;
  }

  box(size, pos, o = {}) { return this.add(box(...size, o), { ...o, pos }); }
  cyl(r, h, pos, o = {}) { return this.add(cyl(r, h, o.seg, o), { ...o, pos }); }

  /** Square beam between two points. */
  beam(a, b, t, o = {}) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = A.distanceTo(B);
    const e = _e.setFromQuaternion(_q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _v.subVectors(B, A).normalize()));
    return this.add(box(t, len, o.t2 || t, { bevel: o.bevel ?? 0 }), { ...o, pos: A.add(B).multiplyScalar(0.5).toArray(), rot: [e.x, e.y, e.z] });
  }
  rod(a, b, r, o = {}) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = A.distanceTo(B);
    const e = _e.setFromQuaternion(_q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _v.subVectors(B, A).normalize()));
    return this.add(cyl(r, len, o.seg || 8, { bevel: 0 }), { ...o, pos: A.add(B).multiplyScalar(0.5).toArray(), rot: [e.x, e.y, e.z] });
  }

  get triangles() { return this.idx.length / 3; }

  /** Splits every edge longer than `max` in half until none is left. Neighbours split at the same points, so no cracks appear. */
  subdivide(max) {
    const S = { pos: 3, nor: 3, uv: 2, col: 4, mat: 4, bone: 1 }, mid = new Map(), m2 = max * max, out = [], P = this.pos;
    const d2 = (a, b) => (P[a * 3] - P[b * 3]) ** 2 + (P[a * 3 + 1] - P[b * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[b * 3 + 2]) ** 2;
    const half = (a, b) => {
      const k = a < b ? a * 4194304 + b : b * 4194304 + a; let i = mid.get(k); if (i !== undefined) return i;
      i = P.length / 3; mid.set(k, i); for (const n in S) for (let c = 0; c < S[n]; c++) this[n].push(n === 'bone' ? this[n][a] : (this[n][a * S[n] + c] + this[n][b * S[n] + c]) / 2); return i;
    };
    const todo = []; for (let i = 0; i < this.idx.length; i += 3) todo.push([this.idx[i], this.idx[i + 1], this.idx[i + 2]]);
    while (todo.length) {
      const [a, b, c] = todo.pop(), ab = d2(a, b), bc = d2(b, c), ca = d2(c, a), far = Math.max(ab, bc, ca);
      if (far <= m2) { out.push(a, b, c); continue; }
      if (far === ab) { const m = half(a, b); todo.push([a, m, c], [m, b, c]); } else if (far === bc) { const m = half(b, c); todo.push([a, b, m], [a, m, c]); } else { const m = half(c, a); todo.push([a, b, m], [m, b, c]); }
    }
    this.idx = out; return this;
  }

  build({ skinned = false } = {}) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 4));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.mat, 4));
    if (skinned) {
      const n = this.bone.length, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { si[i * 4] = this.bone[i]; sw[i * 4] = 1; }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    }
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}
