// Packs what the Blender scripts in art/blender export (art/out/*.bin) into the game's model format.
// `npm run art` runs Blender first (--model) and then packs. Name one model to do only that: `npm run art -- cockpit`. Set BLENDER to the program's path if it is not found.
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import * as THREE from 'three';
import sharp from 'sharp';
import { simplify, compact, dropUnseen, tidy, bakeAO, writeModel } from './lib/mesh.mjs';

const OUT = 'public/models/';
/** Returns the mesh in the stream layout used by scripts/lib/mesh.mjs. */
export function readExport(path) {
  const f = readFileSync(path), n = f.readUInt32LE(0), head = JSON.parse(f.subarray(4, 4 + n)), buf = f.buffer.slice(f.byteOffset + 4 + n, f.byteOffset + f.length); let at = 0;
  const take = (T, k) => { const a = new T(buf, at, k); at += k * 4; return a; }, V = head.verts;
  const pos = [...take(Float32Array, V * 3)], nor = [...take(Float32Array, V * 3)], uv = [...take(Float32Array, V * 2)], mid = take(Uint32Array, V), bone = [...take(Uint32Array, V)], pattern = [...take(Uint32Array, V)], idx = [...take(Uint32Array, head.tris * 3)], col = [], mat = [];
  const mats = head.mats.map(([, hex, r, m, g]) => { const c = new THREE.Color(hex); return [[c.r, c.g, c.b], [r, m, g]]; });
  for (const k of mid) { col.push(...mats[k][0]); mat.push(...mats[k][1]); }
  return { mesh: { pos, nor, uv, col, mat, bone, pattern, idx }, meta: head.meta };
}

async function arm() {
  const { mesh, meta } = readExport('art/out/arm.bin');
  const placed = (m) => ({ ...m, pos: m.pos.map((v, i) => v + meta.place[m.bone[(i / 3) | 0]][i % 3]) }); // bones side by side as in a real arm, so they shade each other correctly
  const lods = []; for (const [tris, error, rays] of [[15000, 0.004, 48], [3200, 0.05, 24]]) { const m = await simplify(mesh, tris, { error }); lods.push({ mesh: m, ao: bakeAO(placed(m), { dist: 0.3, bias: 0.004, rays }) }); }
  await writeModel(OUT + 'arm.rwm', lods, { fore: meta.fore });
}

const SEEN_FROM = [-0.8, -0.65, -0.62, 0.8, 0.45, 0.85]; // everywhere the pilot's eyes can be, with room to spare
const DETAIL = +(process.env.DETAIL || 0.001); // metres

/** The cockpit: fixed parts and moving parts as two meshes, plus one light map. RGB holds the cabin lamps (square root of light / max), alpha how much sky each spot sees. */
async function cockpit() {
  const { mesh, meta } = readExport('art/out/cockpit.bin'), { controls, light: size } = meta;
  for (let i = 1; i < mesh.uv.length; i += 2) mesh.uv[i] = 1 - mesh.uv[i]; // Blender counts v from the bottom, the game from the top
  const part = (keep) => { const idx = []; for (let i = 0; i < mesh.idx.length; i += 3) if (keep(mesh.bone[mesh.idx[i]])) idx.push(mesh.idx[i], mesh.idx[i + 1], mesh.idx[i + 2]); return compact({ ...mesh, idx }); };
  const f = readFileSync('art/out/cockpit-light.f32'), L = new Float32Array(f.buffer, f.byteOffset, f.byteLength / 4), max = 3, out = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) { for (let a = 0; a < 3; a++) out[i * 4 + a] = Math.round(Math.sqrt(Math.min(1, L[i * 4 + a] / max)) * 255); out[i * 4 + 3] = Math.max(1, Math.round(Math.min(1, L[i * 4 + 3]) * 255)); } // alpha never 0, or the encoder may drop the colour there
  const raw = { raw: { width: size, height: size, channels: 4 } }, rgb = await sharp(out, raw).removeAlpha().median(3).raw().toBuffer(), sky = await sharp(out, raw).extractChannel(3).median(3).raw().toBuffer();
  for (let i = 0; i < size * size; i++) { for (let a = 0; a < 3; a++) out[i * 4 + a] = rgb[i * 3 + a]; out[i * 4 + 3] = Math.max(1, sky[i]); }
  const info = await sharp(out, raw).webp({ quality: 82, alphaQuality: 70, smartSubsample: true, effort: 5 }).toFile(OUT + 'cockpit-light.webp'); console.log(OUT + 'cockpit-light.webp', (info.size / 1024) | 0, 'kB');
  const fixed = dropUnseen(part((b) => b === 0), SEEN_FROM);
  // the lettering (the only parts that glow 0.2 or 0.3) keeps its full shape, or it gets hard to read
  await writeModel(OUT + 'cockpit.rwm', [{ mesh: await tidy(fixed, DETAIL, (i) => fixed.mat[i * 3 + 2] === 0.2 || fixed.mat[i * 3 + 2] === 0.3) }, { mesh: part((b) => b > 0) }], { controls, lightMax: max });
}

const jobs = { arm, cockpit }, want = process.argv.slice(2).filter((a) => !a.startsWith('--')), model = process.argv.includes('--model');
const blender = process.env.BLENDER || ['5.1', '5.0', '4.5'].map((v) => `C:/Program Files/Blender Foundation/Blender ${v}/blender.exe`).find(existsSync) || 'blender';
for (const [k, f] of Object.entries(jobs)) {
  if (want.length && !want.includes(k)) continue;
  if (model) { const r = spawnSync(blender, ['-b', '--factory-startup', '--python-exit-code', '1', '--python', `art/blender/${k}.py`], { encoding: 'utf8' }); if (r.status !== 0) throw new Error(`Blender failed on ${k}: ${r.error?.message || (r.stdout + r.stderr).slice(-1500)}`); }
  await f();
}
