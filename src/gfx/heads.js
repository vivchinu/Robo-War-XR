// Robot heads. Each fills two bones: the skull and a jaw that opens for roars. -Z is forward, the origin is the neck joint.
import { PATTERN as P, cyl, lathe, sphere } from './builder.js';

export const JAW_PIVOT = [0, 0.2, 0.06];
const HALF = Math.PI / 2;

/** Camera eye: stacked housing rings, an iris disc and optional shutter lids that give it an expression. */
export function eye(b, pos, r, color, { rot = [0, 0, 0], lids = 0, tilt = 0, dark = 0x101216, steel = 0x868c92, lid = 0x2a2d32, deep = 1 } = {}) {
  const D = { color: dark, rough: 0.5, metal: 0.7 }, S = { color: steel, rough: 0.22, metal: 0.95 };
  b.group(pos, rot, [1, 1, 1], () => {
    b.group([0, 0, 0], [-HALF, 0, 0], [1, 1, 1], () => { // local +Y looks out of the lens
      b.cyl(r * 1.5, r * 1.1 * deep, [0, -r * 0.62 * deep, 0], { ...D, seg: 24, bevel: r * 0.16 });
      b.add(lathe([[r * 1.02, -r * 0.1], [r * 1.36, -r * 0.1], [r * 1.36, r * 0.16], [r * 1.26, r * 0.26], [r * 1.1, r * 0.26], [r * 1.02, r * 0.02], [r * 1.02, -r * 0.1]], 28), S);
      b.add(cyl(r * 1.06, r * 0.08, 28, { bevel: 0 }), { color, emissive: 1, rough: 0.15, metal: 0, pattern: P.EYE, uv: 1 / (r * 1.06) });
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; b.cyl(r * 0.075, r * 0.12, [Math.cos(a) * r * 1.42, r * 0.02, Math.sin(a) * r * 1.42], { ...S, seg: 6, bevel: 0.002 }); }
    });
    if (lids) for (const s of [-1, 1]) b.box([r * 3.1, r * 0.9, r * 0.5], [0, s * r * (1.42 - lids * 0.75), -r * 0.2], { color: lid, rough: 0.42, metal: 0.45, bevel: r * 0.12, rot: [s * 0.5, 0, tilt * (s > 0 ? 1 : 0.4)] });
  });
}

const bolts = (b, list, r, o) => list.forEach((p) => b.add(cyl(r, r * 0.9, 6, { bevel: r * 0.2 }), { ...o, pos: p, rot: [HALF, 0, 0] }));
const tooth = (b, pos, w, h, o, rot = [0, 0, 0]) => b.box([w, h, w * 0.8], pos, { ...o, top: [0.15, 0.2, 0, -w * 0.12], bevel: w * 0.08, rot });

/** kind: which robot. m: { armor, plate, dark, steel, pale, glow } material presets. HEAD and JAW are bone ids. */
export function buildHead(b, kind, m, { HEAD, JAW }) {
  const { armor, plate, dark, steel, pale, glow } = m, mirror = (fn) => { for (const s of [-1, 1]) b.group([0, 0, 0], [0, 0, 0], [s, 1, 1], () => fn(s)); };
  b.setBone(HEAD);
  // Neck shared by all: ribbed column, collar and four rams
  b.cyl(0.19, 0.42, [0, -0.02, 0.03], { ...dark, seg: 16 });
  for (let i = 0; i < 4; i++) b.cyl(0.215 - i * 0.006, 0.035, [0, -0.13 + i * 0.075, 0.03], { ...steel, seg: 18, bevel: 0.008 });
  for (const [x, z] of [[0.2, -0.1], [-0.2, -0.1], [0.19, 0.19], [-0.19, 0.19]]) { b.rod([x * 1.25, -0.2, z * 1.3], [x, 0.2, z], 0.026, { ...steel, seg: 7 }); b.rod([x * 1.25, -0.2, z * 1.3], [x * 1.1, 0.02, z * 1.12], 0.042, { ...dark, seg: 7 }); }

  if (kind === 'cab') {
    // The player's robot: a work-vehicle cab grown into a helmet
    b.box([0.66, 0.46, 0.66], [0, 0.4, 0.02], { ...dark, bevel: 0.05 });
    b.box([0.72, 0.2, 0.62], [0, 0.66, 0.05], { ...armor, bevel: 0.06, top: [0.82, 0.78, 0, 0.03] });
    b.box([0.3, 0.06, 0.6], [0, 0.765, 0.05], { ...plate, bevel: 0.02, top: [0.8, 0.9, 0, 0] });
    b.box([0.5, 0.3, 0.24], [0, 0.46, 0.36], { ...armor, bevel: 0.05, top: [0.85, 0.8, 0, 0] });
    b.box([0.34, 0.16, 0.05], [0, 0.46, 0.49], { ...dark, pattern: P.VENT });
    for (let i = -2; i <= 2; i++) b.box([0.152, 0.2, 0.05], [i * 0.143, 0.485, -0.36 + Math.abs(i) ** 1.6 * 0.026], { color: 0x07141c, rough: 0.05, metal: 0.7, bevel: 0.008, rot: [-0.16, -i * 0.15, 0] }); // faceted windscreen
    for (let i = -2; i <= 2; i++) b.box([0.128, 0.018, 0.03], [i * 0.143, 0.43, -0.392 + Math.abs(i) ** 1.6 * 0.026], { color: glow.color, emissive: 1, bevel: 0.003, rot: [-0.16, -i * 0.15, 0] });
    b.box([0.8, 0.06, 0.2], [0, 0.605, -0.33], { ...armor, bevel: 0.02, top: [0.9, 0.7, 0, 0.03] }); // brow
    b.box([0.62, 0.02, 0.1], [0, 0.638, -0.33], { ...dark, pattern: P.HAZARD, uv: 3, bevel: 0.003 });
    b.box([0.76, 0.1, 0.13], [0, 0.79, -0.14], { ...dark, bevel: 0.025 }); // light bar
    for (let i = 0; i < 6; i++) { const x = -0.3 + i * 0.12; b.add(cyl(0.046, 0.05, 14, { bevel: 0.008 }), { ...steel, pos: [x, 0.79, -0.205], rot: [HALF, 0, 0] }); b.add(cyl(0.036, 0.056, 14, { bevel: 0.004 }), { color: 0xfff1d0, emissive: 1.1, pos: [x, 0.79, -0.207], rot: [HALF, 0, 0] }); }
    b.cyl(0.05, 0.1, [0.2, 0.84, 0.16], { color: 0xff7a10, emissive: 0.9, seg: 12, bevel: 0.02 }); b.cyl(0.06, 0.03, [0.2, 0.79, 0.16], { ...dark, seg: 12 });
    mirror((s) => {
      b.box([0.1, 0.42, 0.52], [0.375, 0.42, 0.05], { ...armor, bevel: 0.035, top: [0.8, 0.75, -0.02, 0.03] }); // cheek
      b.box([0.03, 0.2, 0.26], [0.43, 0.42, 0.08], { ...dark, pattern: P.VENT, uv: 1.6, bevel: 0.006 });
      b.add(cyl(0.13, 0.1, 18, { bevel: 0.02 }), { ...dark, pos: [0.42, 0.6, 0.1], rot: [0, 0, HALF] }); b.add(cyl(0.09, 0.125, 18, { bevel: 0.015 }), { ...steel, pos: [0.42, 0.6, 0.1], rot: [0, 0, HALF] }); b.add(cyl(0.04, 0.14, 12), { ...glow, pos: [0.42, 0.6, 0.1], rot: [0, 0, HALF] });
      eye(b, [0.265, 0.3, -0.36], 0.058, 0xfff0cf, { rot: [0, -0.18, 0] });
      b.beam([0.34, 0.24, -0.3], [0.41, 0.2, 0.12], 0.05, { ...steel, bevel: 0.01 });
      if (s > 0) { b.rod([0.36, 0.7, 0.24], [0.42, 1.25, 0.34], 0.011, { ...dark, seg: 6 }); b.cyl(0.02, 0.05, [0.42, 1.26, 0.342], { color: 0xff2a12, emissive: 0.9, seg: 8 }); } else b.rod([0.36, 0.7, 0.24], [0.4, 1.0, 0.3], 0.011, { ...dark, seg: 6 });
    });
    b.setBone(JAW);
    b.box([0.46, 0.16, 0.2], [0, 0.21, -0.3], { ...plate, bevel: 0.04, top: [1.15, 1, 0, 0.02] }); b.box([0.32, 0.08, 0.04], [0, 0.225, -0.405], { ...dark, pattern: P.VENT, uv: 1.8, bevel: 0.006 });
    mirror(() => b.box([0.09, 0.14, 0.34], [0.27, 0.19, -0.16], { ...armor, bevel: 0.03 }));
  } else if (kind === 'dozer') {
    // RIVET: one enormous welding-lens eye over an excavator bucket
    b.box([0.76, 0.52, 0.66], [0, 0.45, 0.06], { ...dark, bevel: 0.07 });
    b.box([0.82, 0.24, 0.72], [0, 0.72, 0.06], { ...armor, bevel: 0.08, top: [0.72, 0.7, 0, 0.04] });
    b.box([0.92, 0.12, 0.34], [0, 0.71, -0.28], { ...armor, bevel: 0.03, rot: [0.28, 0, 0] }); // heavy brow
    b.box([0.74, 0.03, 0.14], [0, 0.772, -0.29], { ...armor, pattern: P.HAZARD, uv: 2.2, rot: [0.28, 0, 0], bevel: 0.004 });
    eye(b, [0, 0.47, -0.4], 0.185, glow.color, { lids: 0.45, lid: S(armor), deep: 0.8 });
    for (const x of [-0.31, 0.31]) eye(b, [x, 0.36, -0.36], 0.045, 0xff5a1c, {});
    bolts(b, [[-0.4, 0.68, -0.44], [-0.13, 0.7, -0.45], [0.13, 0.7, -0.45], [0.4, 0.68, -0.44]], 0.022, steel);
    mirror((s) => {
      b.add(cyl(0.2, 0.14, 20, { bevel: 0.03 }), { ...dark, pos: [0.42, 0.46, 0.08], rot: [0, 0, HALF] }); b.add(cyl(0.15, 0.17, 20, { bevel: 0.02 }), { ...pale, pos: [0.42, 0.46, 0.08], rot: [0, 0, HALF] }); b.add(cyl(0.07, 0.2, 10, { bevel: 0.02 }), { ...steel, pos: [0.42, 0.46, 0.08], rot: [0, 0, HALF] });
      b.beam([0.36, 0.8, -0.24], [0.36, 0.96, -0.1], 0.035, { ...steel, bevel: 0.006 }); b.beam([0.36, 0.96, -0.1], [0.36, 0.96, 0.3], 0.035, { ...steel, bevel: 0.006 }); b.beam([0.36, 0.96, 0.3], [0.36, 0.74, 0.4], 0.035, { ...steel, bevel: 0.006 }); // roll cage
      b.box([0.1, 0.2, 0.36], [0.38, 0.62, 0.12], { ...plate, bevel: 0.03 });
      if (s > 0) { b.cyl(0.05, 0.42, [0.28, 1.0, 0.36], { ...steel, seg: 12 }); b.cyl(0.062, 0.1, [0.28, 1.2, 0.36], { ...dark, seg: 12 }); }
    });
    for (const z of [-0.1, 0.1, 0.3]) b.beam([-0.36, 0.96, z], [0.36, 0.96, z], 0.03, { ...steel, bevel: 0.005 });
    b.setBone(JAW);
    b.box([0.82, 0.2, 0.44], [0, 0.12, -0.22], { ...dark, bevel: 0.04, top: [1, 1.05, 0, -0.02] });
    b.box([0.9, 0.2, 0.1], [0, 0.14, -0.45], { ...pale, pattern: P.HAZARD, uv: 1.6, bevel: 0.025, rot: [-0.32, 0, 0] });
    for (let i = 0; i < 6; i++) tooth(b, [-0.36 + i * 0.144, 0.265, -0.49], 0.085, 0.13, steel, [-0.3, 0, 0]);
    mirror(() => { b.box([0.08, 0.24, 0.5], [0.42, 0.15, -0.14], { ...pale, bevel: 0.025, top: [1, 0.7, 0, 0.05] }); b.add(cyl(0.075, 0.12, 14), { ...steel, pos: [0.43, 0.2, 0.06], rot: [0, 0, HALF] }); b.rod([0.36, 0.02, -0.3], [0.38, 0.3, 0.16], 0.028, { ...steel, seg: 8 }); });
  } else if (kind === 'horned') {
    // KRAKEN: a deep-sea skull with six eyes, gills, horns and a split jaw
    b.box([0.5, 0.42, 0.6], [0, 0.45, 0.1], { ...dark, bevel: 0.06 });
    b.box([0.6, 0.26, 0.72], [0, 0.63, 0.0], { ...armor, bevel: 0.06, top: [0.55, 0.72, 0, 0.1] });
    b.box([0.38, 0.22, 0.42], [0, 0.45, -0.36], { ...armor, bevel: 0.05, top: [0.62, 0.8, 0, 0.06] }); // snout
    b.box([0.1, 0.14, 0.6], [0, 0.72, -0.1], { ...plate, bevel: 0.02, top: [0.3, 0.8, 0, 0.05], rot: [0.12, 0, 0] });
    for (let i = 0; i < 3; i++) b.box([0.05, 0.26 - i * 0.04, 0.16], [0, 0.86 - i * 0.05, 0.02 + i * 0.17], { ...plate, bevel: 0.012, top: [0.4, 0.35, 0, 0.09] }); // dorsal fins
    mirror(() => {
      eye(b, [0.19, 0.53, -0.375], 0.068, glow.color, { rot: [0, -0.42, 0.34], lids: 0.6, lid: S(armor), tilt: 0.1 });
      eye(b, [0.275, 0.475, -0.23], 0.036, glow.color, { rot: [0, -0.95, 0] }); eye(b, [0.3, 0.53, -0.1], 0.028, glow.color, { rot: [0, -1.2, 0] });
      b.box([0.3, 0.07, 0.24], [0.2, 0.635, -0.34], { ...armor, bevel: 0.02, rot: [0.1, -0.3, 0.36] }); // angry brow
      for (let i = 0; i < 4; i++) { b.box([0.03, 0.2 - i * 0.02, 0.05], [0.285, 0.36, -0.06 + i * 0.085], { ...plate, bevel: 0.008, rot: [0, 0.6, 0] }); b.box([0.012, 0.15 - i * 0.015, 0.02], [0.27, 0.36, -0.02 + i * 0.085], { ...glow, bevel: 0 }); } // gills
      const h = [[0.24, 0.68, 0.06], [0.46, 0.84, 0.14], [0.6, 1.04, 0.08], [0.62, 1.24, -0.1], [0.54, 1.36, -0.3]]; // horn
      for (let i = 0; i < 4; i++) { b.rod(h[i], h[i + 1], 0.078 - i * 0.017, { ...pale, seg: 12 }); b.add(sphere(0.08 - i * 0.017, 12, 8), { ...(i ? pale : dark), pos: h[i], scale: i ? 1 : 1.3 }); }
      for (let i = 0; i < 4; i++) tooth(b, [0.035 + i * 0.045, 0.31, -0.55 + i * i * 0.013], 0.035, 0.1, pale, [Math.PI, 0, 0]);
      for (let i = 0; i < 3; i++) b.rod([0.1 + i * 0.06, 0.55 - i * 0.08, 0.38], [0.18 + i * 0.1, -0.12, 0.42 + i * 0.03], 0.024, { ...dark, seg: 6 }); // mane of hoses
    });
    b.setBone(JAW);
    mirror(() => {
      b.beam([0.24, 0.26, 0.02], [0.13, 0.2, -0.46], 0.085, { ...armor, bevel: 0.02, t2: 0.11 }); b.beam([0.13, 0.2, -0.46], [0.05, 0.26, -0.58], 0.06, { ...plate, bevel: 0.015 });
      for (let i = 0; i < 4; i++) tooth(b, [0.06 + i * 0.03, 0.285 - i * 0.005, -0.54 + i * 0.09], 0.032, 0.1, pale);
      b.add(cyl(0.06, 0.08, 12), { ...steel, pos: [0.26, 0.26, 0.04], rot: [0, 0, HALF] });
    });
    b.box([0.2, 0.05, 0.36], [0, 0.17, -0.22], { ...dark, bevel: 0.015, pattern: P.VENT }); b.box([0.07, 0.2, 0.08], [0, 0.07, -0.46], { ...pale, bevel: 0.01, top: [0.15, 0.2, 0, 0], rot: [Math.PI - 0.35, 0, 0] });
  } else {
    // OVERLORD: a masked king with a halo of blades
    b.box([0.46, 0.56, 0.52], [0, 0.46, 0.06], { ...dark, bevel: 0.05 });
    b.box([0.56, 0.3, 0.6], [0, 0.72, 0.03], { ...armor, bevel: 0.06, top: [0.66, 0.68, 0, 0.05] });
    b.box([0.12, 0.42, 0.1], [0, 0.72, -0.3], { ...plate, bevel: 0.02, top: [0.35, 0.5, 0, 0.07] }); // forehead crest
    b.box([0.4, 0.2, 0.05], [0, 0.51, -0.27], { color: 0x040406, rough: 0.12, metal: 0.8, bevel: 0.01 });
    b.box([0.018, 0.26, 0.03], [0, 0.4, -0.335], { ...glow, bevel: 0.003 });
    for (const x of [-1, 0, 1]) b.box([0.05, x ? 0.42 : 0.6, 0.07], [x * 0.2, x ? 1.02 : 1.13, -0.06 + Math.abs(x) * 0.06], { ...plate, bevel: 0.01, top: [0.12, 0.3, x * 0.05, 0.05], rot: [0, 0, -x * 0.16] });
    mirror(() => {
      eye(b, [0.115, 0.51, -0.3], 0.054, glow.color, { rot: [0, -0.12, 0.2], lids: 0.28, lid: S(plate), tilt: 0.1 });
      b.box([0.19, 0.4, 0.1], [0.155, 0.31, -0.28], { ...pale, bevel: 0.03, top: [1.15, 1, 0.02, 0.02], rot: [0.06, -0.38, 0.06] }); // mask cheek
      b.box([0.03, 0.34, 0.03], [0.17, 0.31, -0.342], { ...plate, bevel: 0.006, rot: [0.06, -0.38, 0.06] });
      b.box([0.22, 0.05, 0.12], [0.13, 0.605, -0.31], { ...pale, bevel: 0.015, rot: [0.1, -0.25, 0.24] });
      b.box([0.08, 0.46, 0.42], [0.29, 0.52, 0.06], { ...armor, bevel: 0.03, top: [0.7, 0.7, -0.04, 0.05] }); b.box([0.025, 0.3, 0.05], [0.335, 0.52, -0.06], { ...plate, bevel: 0.005 });
      b.box([0.06, 0.36, 0.09], [0.35, 0.95, 0.06], { ...plate, bevel: 0.01, top: [0.12, 0.3, 0.06, 0.05], rot: [0, 0, -0.42] });
    });
    b.group([0, 0.62, 0.36], [0.12, 0, 0], [1, 1, 1], () => { // halo
      for (let i = 0; i < 14; i++) { const a = -0.55 + (i / 13) * (Math.PI + 1.1), c = Math.cos(a), s = Math.sin(a), long = i % 2 ? 0.2 : 0.34; b.box([0.17, 0.05, 0.05], [c * 0.52, s * 0.52, 0], { ...dark, bevel: 0.01, rot: [0, 0, a + HALF] }); b.box([0.035, long, 0.03], [c * (0.56 + long / 2), s * (0.56 + long / 2), 0], { ...plate, bevel: 0.006, top: [0.1, 0.4, 0, 0], rot: [0, 0, a - HALF] }); b.box([0.09, 0.016, 0.02], [c * 0.493, s * 0.493, -0.022], { ...glow, bevel: 0, rot: [0, 0, a + HALF] }); }
    });
    b.setBone(JAW);
    b.box([0.24, 0.2, 0.14], [0, 0.12, -0.28], { ...pale, bevel: 0.03, top: [1.4, 1.1, 0, 0.02] }); b.box([0.05, 0.26, 0.05], [0, 0.07, -0.35], { ...plate, bevel: 0.01, top: [0.2, 0.3, 0, 0], rot: [Math.PI - 0.1, 0, 0] });
    mirror(() => b.box([0.05, 0.12, 0.34], [0.21, 0.17, -0.1], { ...armor, bevel: 0.02 }));
  }
}
const S = (o) => o.color;

/** Sensor turret for MARK 5, in that model's own metres. Sits in the recess between the two nose shells. */
export function buildSiegeHead(b, { HEAD, JAW }) {
  const dark = { color: 0x0f1114, rough: 0.5, metal: 0.7 }, plate = { color: 0x40464e, rough: 0.4, metal: 0.55 }, steel = { color: 0x868c92, rough: 0.25, metal: 0.95 }, red = { color: 0x8a2208, rough: 0.4, metal: 0.3 }, hot = 0xff5a14;
  b.setBone(HEAD);
  b.group([0, 3.72, -1.02], [0, 0, 0], [1, 1, 1], () => {
    b.box([0.72, 0.34, 0.3], [0, 0, 0.02], { ...dark, bevel: 0.05 });
    eye(b, [0, 0, -0.2], 0.13, hot, { lids: 0.7, lid: 0x40464e });
    for (const s of [-1, 1]) {
      eye(b, [s * 0.27, 0.035, -0.15], 0.062, hot, { rot: [0, -s * 0.25, 0] }); eye(b, [s * 0.29, -0.105, -0.12], 0.036, hot, { rot: [0, -s * 0.3, 0] });
      b.box([0.1, 0.5, 0.42], [s * 0.42, 0.0, 0.02], { ...plate, bevel: 0.03, top: [0.7, 0.8, -s * 0.03, 0.04] }); b.box([0.03, 0.3, 0.2], [s * 0.475, 0, -0.02], { ...red, bevel: 0.01 });
      b.rod([s * 0.36, 0.2, 0.0], [s * 0.42, 0.85, 0.42], 0.012, { ...dark, seg: 6 }); b.cyl(0.02, 0.05, [s * 0.42, 0.86, 0.42], { color: 0xff2a12, emissive: 0.9, seg: 8 });
    }
    b.box([0.84, 0.09, 0.34], [0, 0.215, -0.1], { ...red, bevel: 0.025, rot: [0.3, 0, 0] }); // brow
    b.box([0.62, 0.02, 0.13], [0, 0.262, -0.11], { ...dark, pattern: P.HAZARD, uv: 2.4, bevel: 0.003, rot: [0.3, 0, 0] });
    bolts(b, [[-0.35, 0.17, -0.25], [0.35, 0.17, -0.25]], 0.022, steel);
  });
  b.setBone(JAW);
  b.group([0, 3.36, -0.98], [0, 0, 0], [1, 1, 1], () => {
    b.box([0.6, 0.16, 0.34], [0, 0, 0], { ...plate, bevel: 0.04, top: [1.12, 1.05, 0, 0] }); b.box([0.44, 0.07, 0.04], [0, 0.0, -0.18], { ...dark, pattern: P.VENT, uv: 1.8, bevel: 0.006 });
    for (let i = 0; i < 5; i++) tooth(b, [-0.24 + i * 0.12, 0.11, -0.16], 0.06, 0.09, steel);
    for (const s of [-1, 1]) b.box([0.08, 0.2, 0.44], [s * 0.35, 0.04, 0.06], { ...red, bevel: 0.025 });
  });
}
