// Turns the downloaded models into small, rigged game files in public/models/.
//   node scripts/build-models.mjs        (put the two downloads from CREDITS.md in models-src/ first)
import sharp from 'sharp';
import { readGLB, image, flatten, components, emptyMesh, append, simplify, bakeAO, writeModel } from './lib/mesh.mjs';
import * as THREE from 'three';

const OUT = 'public/models/', only = process.argv[2];
const V = (a) => new THREE.Vector3(...a);

// ---------------------------------------------------------------- "Mech with arms" -> the boss, MARK 5
// Bones match src/gfx/mech.js: 1 hull, 2 nose, 3/4 upper arm, 5/6 forearm, 7/8 fist, 9/10 thigh, 11/12 shin, 13/14 foot.
export const MECH = {
  scale: 5.4, cx: -2.5885, ground: -0.385, hipZ: 1.39,
  joints: { shoulder: [-2.415, 0.433, 1.044], elbow: [-2.067, 0.235, 1.34], wrist: [-1.888, 0.23, 1.804], fist: [-1.84, 0.27, 2.0], hip: [-2.387, 0.322, 1.39], knee: [-2.387, 0.066, 1.5], ankle: [-2.387, -0.315, 1.445] },
};

async function buildMech() {
  const { scale: S, cx, ground, hipZ, joints } = MECH;
  const toGame = (p) => V([-(p[0] - cx) * S, (p[1] - ground) * S, -(p[2] - hipZ) * S]);
  const J = Object.fromEntries(Object.entries(joints).map(([k, v]) => [k, toGame(v)]));
  const doc = await readGLB('models-src/mech_with_arms.glb'), src = flatten(doc, (n) => !/pPipe3/.test(n.getName())), parts = components(src);
  const seg = (c, a, b) => new THREE.Line3(J[a] ?? a, J[b] ?? b).closestPointToPoint(c, true, new THREE.Vector3()).distanceTo(c) / S;
  const hull = [toGame([cx, 0.36, 1.14]), toGame([cx, 0.3, 1.5])], guns = [toGame([-2.478, 0.17, 1.46]), toGame([-2.49, 0.02, 1.54])];
  const out = emptyMesh(), count = {};
  for (const c of parts) {
    const p = toGame(c.center), dx = c.center[0] - cx; if (dx < -0.03) continue; // the other half is mirrored below
    const size = c.size, score = {
      1: new THREE.Line3(...hull).closestPointToPoint(p, true, new THREE.Vector3()).distanceTo(p) / S / 0.13,
      2: c.center[2] > 1.47 && Math.abs(dx) < 0.03 ? 0 : new THREE.Line3(...guns).closestPointToPoint(p, true, new THREE.Vector3()).distanceTo(p) / S / 0.045, // front shells and the two chin guns
      3: Math.min(seg(p, 'shoulder', 'elbow') / 0.08), 5: seg(p, 'elbow', 'wrist') / 0.09, 7: seg(p, 'wrist', 'fist') / 0.09,
      9: seg(p, 'hip', 'knee') / 0.085, 11: seg(p, 'knee', 'ankle') / 0.05, 13: seg(p, 'ankle', toGame([-2.387, -0.36, 1.52])) / 0.075,
    };
    const bone = +Object.keys(score).reduce((a, b) => (score[b] < score[a] ? b : a));
    if (process.env.DEBUG && size > 0.05) console.log(bone, c.tris.length, size.toFixed(2), 'x' + c.min[0].toFixed(3) + '..' + c.max[0].toFixed(3) + ' y' + c.min[1].toFixed(2) + '..' + c.max[1].toFixed(2) + ' z' + c.min[2].toFixed(2) + '..' + c.max[2].toFixed(2), c.center.map((v) => v.toFixed(3)).join());
    count[bone] = (count[bone] || 0) + 1;
    const center = Math.abs(dx) < 0.03;
    // Paint: the source has none, so big plates, mid parts and small fittings get their own finish.
    const accent = (bone === 7 || bone === 3 || bone === 9) && size > 0.24, plate = size > 0.13;
    const paint = accent ? [0.2, 0.034, 0.012] : plate ? [0.075, 0.084, 0.098] : size > 0.05 ? [0.04, 0.043, 0.048] : [0.17, 0.175, 0.185];
    const mat = accent ? [0.55, 0.12, 0] : plate ? [0.48, 0.4, 0] : size > 0.05 ? [0.5, 0.7, 0] : [0.32, 0.9, 0];
    const m = emptyMesh(), seen = new Map();
    for (const t of c.tris) for (let k = 0; k < 3; k++) {
      const i = src.idx[t + k]; if (seen.has(i)) { m.idx.push(seen.get(i)); continue; }
      const q = toGame([src.pos[i * 3], src.pos[i * 3 + 1], src.pos[i * 3 + 2]]);
      seen.set(i, m.pos.length / 3); m.idx.push(m.pos.length / 3); m.pos.push(q.x, q.y, q.z); m.nor.push(-src.nor[i * 3], src.nor[i * 3 + 1], -src.nor[i * 3 + 2]); m.uv.push(src.uv[i * 2], src.uv[i * 2 + 1]); m.col.push(...paint); m.mat.push(...mat); m.bone.push(bone);
    }
    append(out, m);
    if (!center) { // mirrored twin for the other side
      const r = emptyMesh(); for (const k in r) r[k] = [...m[k]];
      for (let i = 0; i < r.pos.length; i += 3) { r.pos[i] *= -1; r.nor[i] *= -1; }
      for (let i = 0; i < r.idx.length; i += 3) [r.idx[i + 1], r.idx[i + 2]] = [r.idx[i + 2], r.idx[i + 1]];
      if (bone > 2) r.bone = r.bone.map((b) => b + 1);
      append(out, r);
    }
  }
  console.log('parts per bone', count);
  const full = out; console.log('full', full.idx.length / 3, 'tris', full.pos.length / 3, 'verts');
  const lod0 = await simplify(full, 46000, { error: 0.03, share: (b) => (b === 2 ? 1.7 : b === 7 || b === 8 ? 1.2 : 1) }), lod1 = await simplify(full, 11000, { error: 0.1 });
  // The game's left side is index 0 (x < 0), which is where the source arm lands after turning the model round.
  const meta = { joints: Object.fromEntries(Object.entries(J).map(([k, v]) => [k, [Math.abs(v.x), v.y, v.z].map((n) => +n.toFixed(4))])) };
  if (process.env.DEBUG) return;
  await writeModel(OUT + 'mark5.rwm', [{ mesh: lod0, ao: bakeAO(lod0, { dist: 0.9, rays: 32 }) }, { mesh: lod1, ao: bakeAO(lod1, { dist: 0.9, rays: 16 }) }], meta);
  const tex = (f, size, o) => sharp(f).resize(size, size).removeAlpha().webp(o);
  await tex(image(doc, 1), 1024, { quality: 82 }).toFile(OUT + 'mark5-glow.webp');
  await tex(image(doc, 2), 1024, { quality: 88, smartSubsample: true }).toFile(OUT + 'mark5-normal.webp');
}

if (!only || only === 'mech') await buildMech();
if (!only || only === 'kuma') await (await import('./build-kuma.mjs')).default(OUT);
