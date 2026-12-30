// Loads the packed models made by scripts/build-models.mjs. See CREDITS.md for their authors.
import * as THREE from 'three/webgpu';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const url = (f) => `${import.meta.env?.BASE_URL ?? './'}models/${f}`;

/** Returns { meta, lods: [BufferGeometry] } with position, normal, uv, color (rgb + AO), aMat, and either skinIndex + skinWeight or baked aLight. */
export async function loadModel(file) {
  const res = await fetch(url(file)); if (!res.ok) throw new Error(`${file}: ${res.status}`);
  const buf = await res.arrayBuffer(); await MeshoptDecoder.ready;
  const dv = new DataView(buf), len = dv.getUint32(4, true), meta = JSON.parse(new TextDecoder('latin1').decode(new Uint8Array(buf, 8, len))), base = 8 + len;
  const read = ([at, size], count, stride, mode = 'ATTRIBUTES') => { const out = new Uint8Array(count * stride); MeshoptDecoder.decodeGltfBuffer(out, count, stride, new Uint8Array(buf, base + at, size), mode); return out.buffer; };
  const lods = meta.lods.map((l) => {
    const n = l.verts, P = new Uint16Array(read(l.pos, n, 8)), N = new Int8Array(read(l.nor, n, 4)), T = new Uint16Array(read(l.uv, n, 4)), C = new Uint8Array(read(l.col, n, 4)), M = new Uint8Array(read(l.mat, n, 4));
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 4), mat = new Float32Array(n * 4), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), L = l.lit ? new Uint8Array(read(l.lit, n, 4)) : null, lit = L ? new Float32Array(n * 3) : null;
    for (let i = 0; i < n; i++) {
      for (let a = 0; a < 3; a++) { pos[i * 3 + a] = l.min[a] + (P[i * 4 + a] / 65535) * (l.max[a] - l.min[a]); nor[i * 3 + a] = N[i * 4 + a] / 127; col[i * 4 + a] = (C[i * 4 + a] / 255) ** 2; mat[i * 4 + a] = M[i * 4 + a] / 255; if (lit) lit[i * 3 + a] = (L[i * 4 + a] / 255) ** 2 * l.litMax; }
      mat[i * 4 + 3] = M[i * 4 + 3];
      for (let a = 0; a < 2; a++) uv[i * 2 + a] = l.uvMin[a] + (T[i * 2 + a] / 65535) * (l.uvMax[a] - l.uvMin[a]);
      col[i * 4 + 3] = N[i * 4 + 3] / 127; si[i * 4] = P[i * 4 + 3]; sw[i * 4] = 1;
    }
    const g = new THREE.BufferGeometry(), set = (k, a, s) => g.setAttribute(k, new THREE.BufferAttribute(a, s));
    set('position', pos, 3); set('normal', nor, 3); set('uv', uv, 2); set('color', col, 4); set('aMat', mat, 4); if (lit) set('aLight', lit, 3); else { set('skinIndex', si, 4); set('skinWeight', sw, 4); }
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(read(l.idx, l.tris * 3, 4, 'TRIANGLES')), 1));
    g.computeBoundingSphere(); g.userData.triangles = l.tris;
    return g;
  });
  return { meta, lods };
}

/** Mesh textures. The packed models keep glTF's convention, so images are not flipped. */
export async function loadTexture(file, { srgb = false } = {}) {
  const res = await fetch(url(file)); if (!res.ok) throw new Error(`${file}: ${res.status}`);
  const t = new THREE.Texture(await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
  t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
  return t;
}
