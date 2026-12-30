// Minimal ray tracer for the light bakes: a binned-SAH tree in flat arrays, no allocation per ray.
export class Tracer {
  constructor(pos, idx, leaf = 4) {
    const n = idx.length / 3, tri = (this.tri = new Float64Array(n * 9)), c = new Float32Array(n * 3), lo = new Float32Array(n * 3), hi = new Float32Array(n * 3), order = Int32Array.from({ length: n }, (_, i) => i);
    for (let t = 0; t < n; t++) for (let a = 0; a < 3; a++) { const p = pos[idx[t * 3] * 3 + a], q = pos[idx[t * 3 + 1] * 3 + a], r = pos[idx[t * 3 + 2] * 3 + a]; lo[t * 3 + a] = Math.min(p, q, r) - 1e-6; hi[t * 3 + a] = Math.max(p, q, r) + 1e-6; c[t * 3 + a] = (lo[t * 3 + a] + hi[t * 3 + a]) / 2; }
    const box = [], link = [], BINS = 16; // link: [left child or first triangle, triangle count (0 = inner node)]
    const area = (b) => { const x = b[3] - b[0], y = b[4] - b[1], z = b[5] - b[2]; return x < 0 ? 0 : x * y + y * z + z * x; }, empty = () => [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    const grow = (b, t) => { for (let a = 0; a < 3; a++) { if (lo[t * 3 + a] < b[a]) b[a] = lo[t * 3 + a]; if (hi[t * 3 + a] > b[a + 3]) b[a + 3] = hi[t * 3 + a]; } };
    const build = (node, from, to) => {
      const b = empty(), cb = empty(); for (let i = from; i < to; i++) { const t = order[i]; grow(b, t); for (let a = 0; a < 3; a++) { cb[a] = Math.min(cb[a], c[t * 3 + a]); cb[a + 3] = Math.max(cb[a + 3], c[t * 3 + a]); } }
      for (let a = 0; a < 6; a++) box[node * 6 + a] = b[a]; link[node * 2] = from; link[node * 2 + 1] = to - from; if (to - from <= leaf) return;
      let best = (to - from) * area(b), axis = -1, cut = 0;
      for (let a = 0; a < 3; a++) {
        const w = cb[a + 3] - cb[a]; if (w < 1e-7) continue; const bins = Array.from({ length: BINS }, empty), cnt = new Array(BINS).fill(0);
        for (let i = from; i < to; i++) { const t = order[i], k = Math.min(BINS - 1, (((c[t * 3 + a] - cb[a]) / w) * BINS) | 0); cnt[k]++; grow(bins[k], t); }
        const right = [], acc = empty(); let m = 0; for (let k = BINS - 1; k > 0; k--) { for (let j = 0; j < 3; j++) { acc[j] = Math.min(acc[j], bins[k][j]); acc[j + 3] = Math.max(acc[j + 3], bins[k][j + 3]); } m += cnt[k]; right[k] = m * area(acc); }
        const left = empty(); m = 0; for (let k = 0; k < BINS - 1; k++) { for (let j = 0; j < 3; j++) { left[j] = Math.min(left[j], bins[k][j]); left[j + 3] = Math.max(left[j + 3], bins[k][j + 3]); } m += cnt[k]; const cost = m * area(left) + right[k + 1]; if (m && m < to - from && cost < best) { best = cost; axis = a; cut = k; } }
      }
      if (axis < 0) return;
      const w = cb[axis + 3] - cb[axis]; let i = from, j = to - 1; while (i <= j) { const k = Math.min(BINS - 1, (((c[order[i] * 3 + axis] - cb[axis]) / w) * BINS) | 0); if (k <= cut) i++; else { const s = order[i]; order[i] = order[j]; order[j--] = s; } }
      const l = link.length / 2; link.push(0, 0, 0, 0); box.push(...empty(), ...empty()); link[node * 2] = l; link[node * 2 + 1] = 0; build(l, from, i); build(l + 1, i, to);
    };
    link.push(0, 0); box.push(...empty()); build(0, 0, n);
    this.box = new Float32Array(box); this.link = new Int32Array(link); this.order = order; this.stack = new Int32Array(128); this.t = 0;
    for (let i = 0; i < n; i++) { const t = order[i]; for (let a = 0; a < 3; a++) { const p = pos[idx[t * 3] * 3 + a]; tri[i * 9 + a] = p; tri[i * 9 + 3 + a] = pos[idx[t * 3 + 1] * 3 + a] - p; tri[i * 9 + 6 + a] = pos[idx[t * 3 + 2] * 3 + a] - p; } }
  }
  /** Index of the closest triangle hit before `far` (distance in this.t), or -1. With `any` it stops at the first hit found. */
  cast(ox, oy, oz, dx, dy, dz, far = 1e9, any = false) {
    const { box, link, tri, stack } = this, ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12); let hit = -1, sp = 0, node = 0;
    const enter = (k) => { const o = k * 6, x0 = (box[o] - ox) * ix, x1 = (box[o + 3] - ox) * ix, y0 = (box[o + 1] - oy) * iy, y1 = (box[o + 4] - oy) * iy, z0 = (box[o + 2] - oz) * iz, z1 = (box[o + 5] - oz) * iz; const a = Math.max(0, Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), b = Math.min(far, Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)); return a <= b ? a : 1e30; };
    if (enter(0) === 1e30) return -1;
    for (;;) {
      const first = link[node * 2], count = link[node * 2 + 1];
      if (!count) { const a = enter(first), b = enter(first + 1); if (a !== 1e30 || b !== 1e30) { if (a <= b) { if (b !== 1e30) stack[sp++] = first + 1; node = first; } else { if (a !== 1e30) stack[sp++] = first; node = first + 1; } continue; } }
      else for (let i = first; i < first + count; i++) {
        const o = i * 9, ax = tri[o + 3], ay = tri[o + 4], az = tri[o + 5], bx = tri[o + 6], by = tri[o + 7], bz = tri[o + 8];
        const px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx, det = ax * px + ay * py + az * pz; if (det > -1e-14 && det < 1e-14) continue;
        const inv = 1 / det, tx = ox - tri[o], ty = oy - tri[o + 1], tz = oz - tri[o + 2], u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue;
        const qx = ty * az - tz * ay, qy = tz * ax - tx * az, qz = tx * ay - ty * ax, v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) continue;
        const t = (bx * qx + by * qy + bz * qz) * inv; if (t > 0 && t < far) { far = t; hit = i; if (any) return this.order[i]; }
      }
      if (!sp) break; node = stack[--sp];
    }
    this.t = far; return hit < 0 ? -1 : this.order[hit];
  }
}
