// Shared helpers for the offline model build: reading, welding, simplifying, ambient occlusion and the packed file format.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import { MeshBVH } from 'three-mesh-bvh';
import * as THREE from 'three';
import { writeFileSync } from 'node:fs';

export const readGLB = (path) => new NodeIO().registerExtensions(ALL_EXTENSIONS).read(path);
/** The n-th texture stored inside the model, as an encoded image. */
export const image = (doc, n) => Buffer.from(doc.getRoot().listTextures()[n].getImage());

/** Joins every mesh whose node name passes `keep` into flat arrays in world space. */
export function flatten(doc, keep = () => true) {
  const out = { pos: [], nor: [], uv: [], joint: [], idx: [] }, e = [], v = new THREE.Vector3(), M = new THREE.Matrix4(), N3 = new THREE.Matrix3();
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh || !keep(node)) continue;
    const skinned = !!node.getSkin(); M.fromArray(node.getWorldMatrix()); if (skinned) M.identity(); N3.getNormalMatrix(M);
    for (const p of mesh.listPrimitives()) {
      const A = (n) => p.getAttribute(n), P = A('POSITION'), N = A('NORMAL'), T = A('TEXCOORD_0'), Jn = A('JOINTS_0'), W = A('WEIGHTS_0'), base = out.pos.length / 3, w = [];
      for (let i = 0; i < P.getCount(); i++) {
        v.fromArray(P.getElement(i, e)).applyMatrix4(M); out.pos.push(v.x, v.y, v.z);
        v.fromArray(N.getElement(i, e)).applyMatrix3(N3).normalize(); out.nor.push(v.x, v.y, v.z);
        T.getElement(i, e); out.uv.push(e[0], e[1]);
        if (Jn) { Jn.getElement(i, e); W.getElement(i, w); out.joint.push(e[w.indexOf(Math.max(...w))]); }
      }
      for (const k of p.getIndices().getArray()) out.idx.push(base + k);
    }
  }
  return out;
}

/** Connected pieces of a mesh, matched by position. Returns [{ tris:[first index], min, max, center, size }]. */
export function components({ pos, idx }, grid = 2e4) {
  const n = pos.length / 3, map = new Map(), w = new Int32Array(n);
  for (let i = 0; i < n; i++) { const k = `${Math.round(pos[i * 3] * grid)},${Math.round(pos[i * 3 + 1] * grid)},${Math.round(pos[i * 3 + 2] * grid)}`; if (!map.has(k)) map.set(k, i); w[i] = map.get(k); }
  const par = Int32Array.from({ length: n }, (_, i) => i), find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let i = 0; i < idx.length; i += 3) { const a = find(w[idx[i]]); par[find(w[idx[i + 1]])] = a; par[find(w[idx[i + 2]])] = find(a); }
  const out = new Map();
  for (let i = 0; i < idx.length; i += 3) {
    const r = find(w[idx[i]]); let c = out.get(r); if (!c) out.set(r, (c = { tris: [], min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] })); c.tris.push(i);
    for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) { const v = pos[idx[i + k] * 3 + a]; if (v < c.min[a]) c.min[a] = v; if (v > c.max[a]) c.max[a] = v; }
  }
  return [...out.values()].map((c) => ({ ...c, center: c.min.map((v, a) => (v + c.max[a]) / 2), size: Math.hypot(...c.max.map((v, a) => v - c.min[a])) }));
}

/** Vertex streams used everywhere below: pos(3) nor(3) uv(2) col(3) mat(3: rough, metal, glow) bone(1). */
export const STREAMS = { pos: 3, nor: 3, uv: 2, col: 3, mat: 3, bone: 1 };
export const emptyMesh = () => ({ pos: [], nor: [], uv: [], col: [], mat: [], bone: [], idx: [] });
export function append(dst, src) { const b = dst.pos.length / 3; for (const k in STREAMS) { const d = dst[k], s = src[k]; for (let i = 0; i < s.length; i++) d.push(s[i]); } for (const i of src.idx) dst.idx.push(b + i); return dst; }

/** Drops unused vertices. */
export function compact(m) {
  const map = new Int32Array(m.pos.length / 3).fill(-1), out = emptyMesh(); let n = 0;
  for (const i of m.idx) { if (map[i] < 0) { map[i] = n++; for (const k in STREAMS) for (let a = 0, s = STREAMS[k]; a < s; a++) out[k].push(m[k][i * s + a]); } out.idx.push(map[i]); }
  return out;
}

/** Simplifies each bone's geometry on its own, so joints never tear. `share` weights how the triangle budget is split. */
export async function simplify(m, target, { error = 0.02, share = () => 1 } = {}) {
  await MeshoptSimplifier.ready; MeshoptSimplifier.useExperimentalFeatures = true;
  const bones = new Map(); for (let i = 0; i < m.idx.length; i += 3) { const b = m.bone[m.idx[i]]; if (!bones.has(b)) bones.set(b, []); bones.get(b).push(m.idx[i], m.idx[i + 1], m.idx[i + 2]); }
  const pos = new Float32Array(m.pos), attr = new Float32Array((m.pos.length / 3) * 8);
  for (let i = 0; i < m.pos.length / 3; i++) attr.set([m.nor[i * 3], m.nor[i * 3 + 1], m.nor[i * 3 + 2], m.uv[i * 2], m.uv[i * 2 + 1], m.col[i * 3], m.col[i * 3 + 1], m.mat[i * 3 + 2]], i * 8);
  let sum = 0; for (const [b, ix] of bones) sum += ix.length * share(b);
  const idx = [];
  for (const [b, ix] of bones) {
    const want = Math.max(60, Math.round((target * 3 * ix.length * share(b)) / sum / 3) * 3);
    const [r] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(ix), pos, 3, attr, 8, [0.35, 0.35, 0.35, 0.2, 0.2, 0.3, 0.3, 0.5], null, want, error, ['Prune', 'Permissive']);
    for (const i of r) idx.push(i);
  }
  return compact({ ...m, idx });
}

/** Per-vertex ambient occlusion, cosine-weighted over the hemisphere. Rays that start inside another part count as occluded. */
export function bakeAO(m, { rays = 48, dist = 0.6, occluder = m, ground = null, bias = 0.006 } = {}) {
  const g = new THREE.BufferGeometry(); const op = [...occluder.pos], oi = [...occluder.idx];
  if (ground !== null) { const b = op.length / 3; op.push(-20, ground, -20, 20, ground, -20, 20, ground, 20, -20, ground, 20); oi.push(b, b + 2, b + 1, b, b + 3, b + 2); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(op, 3)); g.setIndex(oi);
  const bvh = new MeshBVH(g), ray = new THREE.Ray(), n = new THREE.Vector3(), t = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), out = new Float32Array(m.pos.length / 3);
  for (let i = 0; i < out.length; i++) {
    n.fromArray(m.nor, i * 3).normalize(); t.set(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).cross(n).normalize(); b.crossVectors(n, t); ray.origin.fromArray(m.pos, i * 3).addScaledVector(n, bias);
    let open = 0;
    for (let k = 0; k < rays; k++) {
      const u = (k + 0.5) / rays, a = k * 2.399963 + i * 0.7, r = Math.sqrt(u), z = Math.sqrt(1 - u); d.copy(n).multiplyScalar(z).addScaledVector(t, r * Math.cos(a)).addScaledVector(b, r * Math.sin(a)); ray.direction.copy(d);
      const h = bvh.raycastFirst(ray, THREE.DoubleSide, 0, dist); open += h ? Math.min(1, h.distance / dist) ** 1.5 * 0.9 : 1;
    }
    out[i] = open / rays;
  }
  return out;
}

const LIGHT_MAX = 4; // brightest baked light the 8-bit stream can hold
/**
 * File layout: "RWXM", header length, JSON header, then meshopt-compressed streams.
 * Streams: pos u16x4 (w = bone), nor i8x4 (w = AO), uv u16x2, col u8x4, mat u8x4 (w = pattern), optional baked light u8x4, index u32.
 */
export async function writeModel(path, lods, meta = {}) {
  await MeshoptEncoder.ready;
  const parts = [], head = { ...meta, lods: [] }; let at = 0;
  const put = (buf, stride, mode) => { const enc = mode === 'TRIANGLES' ? MeshoptEncoder.encodeIndexBuffer(buf, buf.byteLength / 4, 4) : MeshoptEncoder.encodeVertexBuffer(buf, buf.byteLength / stride, stride); parts.push(enc); const r = [at, enc.length]; at += enc.length; return r; };
  for (let { mesh: m, ao } of lods) {
    const n = m.pos.length / 3, min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9], uvMin = [1e9, 1e9], uvMax = [-1e9, -1e9];
    const idx = new Uint32Array(m.idx), [remap, count] = MeshoptEncoder.reorderMesh(idx, true, true); // reorders and remaps idx in place
    for (let i = 0; i < n; i++) { for (let a = 0; a < 3; a++) { min[a] = Math.min(min[a], m.pos[i * 3 + a]); max[a] = Math.max(max[a], m.pos[i * 3 + a]); } for (let a = 0; a < 2; a++) { uvMin[a] = Math.min(uvMin[a], m.uv[i * 2 + a]); uvMax[a] = Math.max(uvMax[a], m.uv[i * 2 + a]); } }
    const pos = new Uint16Array(count * 4), nor = new Int8Array(count * 4), uv = new Uint16Array(count * 2), col = new Uint8Array(count * 4), mat = new Uint8Array(count * 4), lit = m.lit ? new Uint8Array(count * 4) : null, q = (v, a, b, k) => Math.round(((v - a) / (b - a || 1)) * k), c8 = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255);
    for (let i = 0; i < n; i++) {
      const j = remap[i]; if (j === 0xffffffff) continue;
      for (let a = 0; a < 3; a++) { pos[j * 4 + a] = q(m.pos[i * 3 + a], min[a], max[a], 65535); nor[j * 4 + a] = Math.round(m.nor[i * 3 + a] * 127); col[j * 4 + a] = c8(Math.sqrt(m.col[i * 3 + a])); mat[j * 4 + a] = c8(m.mat[i * 3 + a]); if (lit) lit[j * 4 + a] = c8(Math.sqrt(m.lit[i * 3 + a] / LIGHT_MAX)); }
      pos[j * 4 + 3] = m.bone?.[i] ?? 0; mat[j * 4 + 3] = m.pattern?.[i] ?? 0; nor[j * 4 + 3] = Math.round((ao ? ao[i] : 1) * 127); for (let a = 0; a < 2; a++) uv[j * 2 + a] = q(m.uv[i * 2 + a], uvMin[a], uvMax[a], 65535);
    }
    const bytes = (t) => new Uint8Array(t.buffer);
    head.lods.push({ verts: count, tris: idx.length / 3, min, max, uvMin, uvMax, pos: put(bytes(pos), 8), nor: put(bytes(nor), 4), uv: put(bytes(uv), 4), col: put(bytes(col), 4), mat: put(bytes(mat), 4), ...(lit && { lit: put(bytes(lit), 4), litMax: LIGHT_MAX }), idx: put(bytes(idx), 4, 'TRIANGLES') });
  }
  let json = JSON.stringify(head); while ((json.length + 8) % 4) json += ' ';
  const h = Buffer.alloc(8); h.write('RWXM', 0, 'latin1'); h.writeUInt32LE(json.length, 4);
  const file = Buffer.concat([h, Buffer.from(json, 'latin1'), ...parts]); writeFileSync(path, file);
  console.log(path, (file.length / 1024) | 0, 'kB', head.lods.map((l) => `${l.tris} tris / ${l.verts} verts`).join(' | '));
}
