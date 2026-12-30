// Procedural textures, generated once at startup. No image downloads.
import * as THREE from 'three/webgpu';

export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function lattice(period, seed) { const r = rng(seed), a = new Float32Array(period * period); for (let i = 0; i < a.length; i++) a[i] = r(); return a; }

/** Tileable fractal value noise, normalised to 0..1. */
export function tileNoise(size, basePeriod, octaves, seed, gain = 0.5) {
  const out = new Float32Array(size * size);
  let amp = 1, period = basePeriod;
  for (let o = 0; o < octaves && period <= size; o++, amp *= gain, period *= 2) {
    const L = lattice(period, seed + o * 101), k = period / size;
    for (let y = 0; y < size; y++) {
      const fy = y * k, y0 = fy | 0, ty = fy - y0, sy = ty * ty * (3 - 2 * ty), r0 = y0 * period, r1 = ((y0 + 1) % period) * period;
      for (let x = 0; x < size; x++) {
        const fx = x * k, x0 = fx | 0, tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % period;
        const a = L[r0 + x0], b = L[r0 + x1], c = L[r1 + x0], d = L[r1 + x1];
        out[y * size + x] += amp * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy);
      }
    }
  }
  let lo = Infinity, hi = -Infinity;
  for (const v of out) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo);
  return out;
}

function finish(data, size, { srgb = false } = {}) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** R: grime, G: scratches and chips, B: large blotches, A: fine grain. */
export function createDetailTexture(size = 512) {
  const grime = tileNoise(size, 8, 5, 11), blot = tileNoise(size, 3, 4, 77), grain = tileNoise(size, 128, 2, 5), chips = tileNoise(size, 48, 3, 31, 0.8);
  const scratch = new Float32Array(size * size), r = rng(99);
  for (let i = 0; i < 260; i++) {
    let x = r() * size, y = r() * size; const a = r() * Math.PI * 2, len = 8 + r() * 70, w = 0.35 + r() * 0.65;
    for (let k = 0; k < len; k++) { x += Math.cos(a); y += Math.sin(a) + (r() - 0.5) * 0.3; const p = (((y | 0) % size + size) % size) * size + (((x | 0) % size + size) % size); scratch[p] = Math.max(scratch[p], w); }
  }
  const d = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    d[i * 4] = grime[i] * 255;
    d[i * 4 + 1] = Math.min(1, Math.max(scratch[i] * 0.8, chips[i] * (0.62 + 0.5 * blot[i]))) * 255;
    d[i * 4 + 2] = blot[i] * 255;
    d[i * 4 + 3] = grain[i] * 255;
  }
  return finish(d, size);
}

/** Wet asphalt. RG: normal xy, B: puddle height field, A: aggregate brightness. */
export function createAsphaltTexture(size = 512) {
  const fine = tileNoise(size, 96, 3, 21, 0.7), mid = tileNoise(size, 14, 4, 8), pud = tileNoise(size, 3, 5, 55, 0.48);
  const h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) h[i] = fine[i] * 0.75 + mid[i] * 0.6;
  const d = new Uint8Array(size * size * 4), at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, nx = (at(x - 1, y) - at(x + 1, y)) * 1.4, ny = (at(x, y - 1) - at(x, y + 1)) * 1.4, l = Math.hypot(nx, ny, 1);
    d[i * 4] = (nx / l * 0.5 + 0.5) * 255; d[i * 4 + 1] = (ny / l * 0.5 + 0.5) * 255;
    d[i * 4 + 2] = pud[i] * 255; d[i * 4 + 3] = (fine[i] * 0.6 + mid[i] * 0.4) * 255;
  }
  return finish(d, size);
}

/** Overcast, stormy equirectangular sky with one bright break in the clouds. Mirrored below the horizon for wet-ground reflections. */
export function createSky(w = 1024, h = 512) {
  const n1 = tileNoise(512, 4, 6, 3, 0.55), n2 = tileNoise(512, 9, 5, 42, 0.5);
  const samp = (n, u, v) => {
    u = ((u % 1) + 1) % 1 * 512; v = ((v % 1) + 1) % 1 * 512;
    const x = u | 0, y = v | 0, tx = u - x, ty = v - y, x1 = (x + 1) & 511, y1 = (y + 1) & 511;
    return (n[y * 512 + x] * (1 - tx) + n[y * 512 + x1] * tx) * (1 - ty) + (n[y1 * 512 + x] * (1 - tx) + n[y1 * 512 + x1] * tx) * ty;
  };
  const mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const data = new Float32Array(w * h * 4);
  // Light break: high, ahead and to the left of the arena. Must match SUN_DIR in world.js.
  const sun = new THREE.Vector3(-0.45, 0.62, -0.64).normalize();
  for (let j = 0; j < h; j++) {
    const lat = (0.5 - (j + 0.5) / h) * Math.PI; // +pi/2 at the top row
    const yy = Math.sin(lat), cy = Math.cos(lat), up = Math.abs(yy);
    for (let i = 0; i < w; i++) {
      const lon = ((i + 0.5) / w - 0.5) * Math.PI * 2, x = Math.cos(lon) * cy, z = Math.sin(lon) * cy;
      const p = 1 / (up + 0.16), cu = x * p * 0.11, cv = z * p * 0.11;
      let c = samp(n1, cu, cv) * 0.65 + samp(n2, cu * 2.1 + 0.3, cv * 2.1) * 0.35;
      c = ss(0.3, 0.74, c);
      const horizon = Math.exp(-up * 5.5), s = Math.max(0, x * sun.x + up * sun.y + z * sun.z);
      const glow = Math.pow(s, 6) * 0.55 + Math.pow(s, 48) * 2.2;
      let r = mix(0.085, 0.4, c), g = mix(0.12, 0.47, c), b = mix(0.17, 0.54, c);
      r = mix(r, 0.52, horizon * 0.8); g = mix(g, 0.56, horizon * 0.8); b = mix(b, 0.59, horizon * 0.8);
      const lit = glow * (0.35 + c * 0.9);
      const k = (h - 1 - j) * w + i; // DataTexture rows start at v = 0 (bottom)
      data[k * 4] = r + lit * 1.0; data[k * 4 + 1] = g + lit * 0.96; data[k * 4 + 2] = b + lit * 0.88; data[k * 4 + 3] = 1;
    }
  }
  const half = new Uint16Array(data.length);
  for (let i = 0; i < data.length; i++) half[i] = THREE.DataUtils.toHalfFloat(data[i]);
  const tex = new THREE.DataTexture(half, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.wrapS = THREE.RepeatWrapping;
  tex.needsUpdate = true;

  // Small copy for image-based lighting: dark wet ground below, warm portal glow ahead, floodlight strips for reflections.
  const ew = 256, eh = 128, env = new Uint16Array(ew * eh * 4), H = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < eh; j++) for (let i = 0; i < ew; i++) {
    const lat = ((j + 0.5) / eh - 0.5) * Math.PI, lon = ((i + 0.5) / ew - 0.5) * Math.PI * 2, y = Math.sin(lat), x = Math.cos(lon) * Math.cos(lat), z = Math.sin(lon) * Math.cos(lat);
    const s = (Math.floor((j + 0.5) / eh * h) * w + Math.floor((i + 0.5) / ew * w)) * 4;
    const g = y < 0 ? mix(1, 0.16, ss(0, 0.16, -y)) : 1.15;
    let r = data[s] * g, gg = data[s + 1] * g, b = data[s + 2] * g;
    const portal = Math.exp(-((x * x + (y - 0.05) * (y - 0.05)) / 0.05)) * (z < 0 ? 1 : 0);
    r += portal * 3.2; gg += portal * 1.15; b += portal * 0.2;
    if (Math.abs(y - 0.3) < 0.035 && Math.abs(Math.sin(lon * 3 + 0.6)) > 0.82) { r += 5; gg += 5.2; b += 5.6; }
    const k = (j * ew + i) * 4;
    env[k] = H(r); env[k + 1] = H(gg); env[k + 2] = H(b); env[k + 3] = H(1);
  }
  const envTex = new THREE.DataTexture(env, ew, eh, THREE.RGBAFormat, THREE.HalfFloatType);
  envTex.mapping = THREE.EquirectangularReflectionMapping;
  envTex.magFilter = envTex.minFilter = THREE.LinearFilter; envTex.wrapS = THREE.RepeatWrapping;
  envTex.needsUpdate = true;
  return { sky: tex, env: envTex };
}
