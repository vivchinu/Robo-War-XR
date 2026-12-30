// "KUMA Heavy Robot R-9000S" -> the player's arm rig, the yard's service arms and the cockpit's monitor arms.
// Geometry stays in the author's bind pose. Bones: 0 base, 1 bracket, 2 core, 3 motor, 4 long arm, 5 short arm, 6 wrist, 7 tool.
import sharp from 'sharp';
import { readGLB, image, flatten, emptyMesh, splitBones, simplify, bakeAO, writeModel } from './lib/mesh.mjs';

const BONE = { 1: 0, 2: 1, 3: 2, 5: 3, 6: 4, 8: 5, 9: 6, 10: 7 };

export default async function buildKuma(OUT) {
  const doc = await readGLB('models-src/kuma_heavy_robot_r-9000s.glb');
  const src = flatten(doc, (n) => n.getMesh().getName().startsWith('ArmLong.037')); // the second mesh is a cartoon outline
  const m = emptyMesh(); m.pos = src.pos; m.nor = src.nor; m.uv = src.uv; m.idx = src.idx;
  for (let i = 0; i < src.pos.length / 3; i++) { m.col.push(1, 1, 1); m.mat.push(0.5, 0.3, 0); m.bone.push(BONE[src.joint[i]] ?? 0); }
  splitBones(m);
  const lod0 = await simplify(m, 5200, { error: 0.02 }), lod1 = await simplify(m, 2600, { error: 0.08 });
  await writeModel(OUT + 'kuma.rwm', [{ mesh: lod0, ao: bakeAO(lod0, { dist: 3.5, bias: 0.03 }) }, { mesh: lod1, ao: bakeAO(lod1, { dist: 3.5, bias: 0.03, rays: 24 }) }], {
    pivots: { bracket: [-8.67, 13.1, 0.08], core: [-10.11, 6.38, 0.08], motor: [-2.74, 0.51, -0.51], long: [2.53, -2.64, -0.51], short: [-12.47, -12.16, 2.8], wrist: [-19.18, -12.09, 2.8], tool: [-24.13, -12.08, 2.8], tip: [-26.6, -12.08, 2.8] },
  });
  // Paint: KUMA's orange becomes the yard's safety yellow, so the arms match the player's robot.
  const { data, info } = await sharp(image(doc, 0)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 3) {
    const r = data[i], g = data[i + 1], b = data[i + 2], sat = Math.max(r, g, b) - Math.min(r, g, b), k = Math.min(1, Math.max(0, (sat - 40) / 60)) * (r > g && g > b ? 1 : 0);
    data[i] = r + k * (Math.min(255, r * 1.08) - r); data[i + 1] = g + k * (r * 0.62 - g); data[i + 2] = b + k * (r * 0.05 - b);
  }
  const save = (s, size, f, q) => s.resize(size, size).removeAlpha().webp(q).toFile(OUT + f);
  await Promise.all([
    save(sharp(data, { raw: info }), 1024, 'kuma-color.webp', { quality: 84 }),
    save(sharp(image(doc, 1)), 1024, 'kuma-orm.webp', { quality: 80 }),
    save(sharp(image(doc, 3)), 1024, 'kuma-normal.webp', { quality: 88, smartSubsample: true }),
  ]);
}
