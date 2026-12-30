// Cockpit geometry, modelled in code. scripts/bake-cockpit.mjs lights it and writes public/models/cockpit.rwm; the game loads that file.
// Pilot space: origin = eye point, -Z forward, metres, true human scale. After any change here run `npm run bake`.
import { Builder, PATTERN as P, cyl, lathe, sphere } from '../src/gfx/builder.js';

/** Cabin lamps for the bake: position, colour, strength. They power up with the robot and turn red in an alarm. */
export const LAMPS = [
  ...[-1, 1].flatMap((s) => [
    { at: [s * 0.4, 0.5, -0.18], color: [0.8, 0.92, 1], power: 0.05 }, { at: [s * 0.4, 0.5, 0.2], color: [0.8, 0.92, 1], power: 0.05 }, // roof strips
    { at: [s * 0.71, -0.55, -0.35], color: [0.1, 0.65, 1], power: 0.026 }, { at: [s * 0.71, -0.55, 0.1], color: [0.1, 0.65, 1], power: 0.026 }, // sill strips
    { at: [s * 0.6, -0.22, -0.56], color: [0.3, 0.8, 1], power: 0.006 }, { at: [s * 0.47, 0.15, -0.5], color: [0.3, 0.8, 1], power: 0.01 }, // dials, monitors
    { at: [s * 0.33, -1.0, -0.38], color: [1, 0.5, 0.12], power: 0.03 }, // footwell
  ]),
  { at: [0, -0.4, -0.5], color: [0.25, 0.75, 1], power: 0.012 }, { at: [0, 0.42, -0.36], color: [1, 0.62, 0.25], power: 0.012 }, { at: [0, -0.15, 0.5], color: [1, 0.4, 0.1], power: 0.03 },
];

const H = Math.PI / 2;
export function buildShell() {
  const b = new Builder();
  const yellow = { color: 0xdf970d, rough: 0.4, metal: 0.12 }, dark = { color: 0x1b1e23, rough: 0.55, metal: 0.4 }, mid = { color: 0x343a42, rough: 0.5, metal: 0.45 }, pale = { color: 0x8d949b, rough: 0.55, metal: 0.2 };
  const steel = { color: 0x8a9096, rough: 0.28, metal: 0.95 }, rubber = { color: 0x0e0f11, rough: 0.95, metal: 0 }, leather = { color: 0x231c18, rough: 0.72, metal: 0 }, stitch = { color: 0xb07a22, rough: 0.7, metal: 0 }, brass = { color: 0xa97c30, rough: 0.3, metal: 0.9 }, red = { color: 0xa81c0e, rough: 0.35, metal: 0.1 };
  const lit = (color, emissive = 0.8) => ({ color, emissive, rough: 0.4, metal: 0 }), cyan = lit(0x1aa6ff, 0.55), amber = lit(0xff9210, 0.6), hot = lit(0xff2a12, 0.7), green = lit(0x3dff8a, 0.6), white = lit(0xcfe8ff, 0.8);
  const LED = [cyan, amber, green, steel, hot, amber, cyan, steel, green];
  const bolt = (x, y, z, rot = [0, 0, 0], r = 0.006) => b.add(cyl(r, r * 0.8, 6, { bevel: r * 0.2 }), { ...steel, pos: [x, y, z], rot });
  const knob = (x, y, z, r = 0.012, m = dark) => { b.cyl(r, 0.016, [x, y + 0.008, z], { ...m, seg: 14, bevel: 0.003 }); b.cyl(r * 1.25, 0.004, [x, y + 0.002, z], { ...steel, seg: 14, bevel: 0.001 }); b.box([0.002, 0.002, r * 0.8], [x, y + 0.017, z - r * 0.45], { ...white, bevel: 0 }); };
  const toggle = (x, y, z, on = 1, guard = false) => { b.cyl(0.0075, 0.005, [x, y + 0.002, z], { ...steel, seg: 10, bevel: 0.001 }); b.rod([x, y + 0.004, z], [x, y + 0.021, z - on * 0.007], 0.0026, { ...steel, seg: 7 }); b.add(sphere(0.0042, 8, 6), { ...pale, pos: [x, y + 0.022, z - on * 0.0074] }); if (guard) b.box([0.018, 0.016, 0.003], [x, y + 0.012, z + 0.012], { ...red, bevel: 0.001, rot: [0.5, 0, 0] }); };
  const key = (x, y, z, m, w = 0.017) => b.box([w, 0.008, w * 0.8], [x, y + 0.004, z], { ...m, bevel: 0.0022 });
  const hose = (pts, r, m = rubber, seg = 8) => { for (let i = 0; i < pts.length - 1; i++) { b.rod(pts[i], pts[i + 1], r, { ...m, seg }); if (i) b.add(sphere(r, seg, 5), { ...m, pos: pts[i] }); } for (const p of [pts[0], pts.at(-1)]) b.add(sphere(r * 1.45, 8, 5), { ...brass, pos: p }); };

  // ---------------------------------------------------------------- windscreen frame
  b.add(cyl(0.019, 0.98, 18, { bevel: 0.004 }), { ...dark, pos: [0, -0.372, -0.665], rot: [0, 0, H] }); // grab bar
  for (const x of [-0.41, 0.41]) b.add(cyl(0.024, 0.13, 18, { bevel: 0.006 }), { ...rubber, pos: [x, -0.372, -0.665], rot: [0, 0, H] });
  b.box([0.66, 0.024, 0.036], [0, -0.366, -0.655], { ...yellow, bevel: 0.007 });
  for (const x of [-0.31, 0, 0.31]) b.beam([x, -0.385, -0.67], [x, -0.47, -0.7], 0.022, { ...steel, bevel: 0.004 });
  b.box([1.44, 0.07, 0.1], [0, -0.475, -0.74], { ...dark, bevel: 0.02 }); b.box([1.3, 0.012, 0.05], [0, -0.437, -0.735], { ...yellow, pattern: P.HAZARD, uv: 7, bevel: 0.003 });
  b.box([1.34, 0.075, 0.09], [0, 0.505, -0.585], { ...dark, bevel: 0.018 }); b.box([1.1, 0.02, 0.022], [0, 0.462, -0.592], { ...yellow, bevel: 0.005 }); b.box([0.94, 0.008, 0.012], [0, 0.462, -0.576], { ...white, bevel: 0.002 });

  for (const s of [-1, 1]) b.group([0, 0, 0], [0, 0, 0], [s, 1, 1], () => {
    // A-pillar: structure, trim, light and a cable loom
    b.beam([0.755, -0.47, -0.72], [0.632, 0.51, -0.585], 0.06, { ...dark, bevel: 0.012, t2: 0.085 });
    b.beam([0.725, -0.42, -0.69], [0.612, 0.47, -0.562], 0.024, { ...yellow, bevel: 0.006 });
    b.beam([0.742, -0.38, -0.662], [0.63, 0.45, -0.538], 0.007, { ...cyan, bevel: 0.0015 });
    for (let i = 0; i < 6; i++) { const t = i / 5; bolt(0.712 - t * 0.106, -0.36 + t * 0.77, -0.672 + t * 0.117, [H, 0, 0], 0.005); }
    hose([[0.77, -0.44, -0.64], [0.752, -0.15, -0.6], [0.7, 0.18, -0.545], [0.655, 0.43, -0.5]], 0.008); hose([[0.786, -0.44, -0.62], [0.766, -0.12, -0.582], [0.71, 0.2, -0.525], [0.66, 0.44, -0.48]], 0.006, { ...rubber, color: 0x5a1a10 });
    // side window: sill with a padded armrest, B and C pillars, roof rail
    b.beam([0.755, -0.45, -0.7], [0.79, -0.45, 0.52], 0.07, { ...dark, bevel: 0.014 }); b.box([0.07, 0.035, 0.46], [0.745, -0.405, 0.02], { ...leather, bevel: 0.013 }); b.box([0.004, 0.003, 0.43], [0.722, -0.389, 0.02], { ...stitch, bevel: 0.0005 }); b.box([0.004, 0.003, 0.43], [0.768, -0.389, 0.02], { ...stitch, bevel: 0.0005 });
    b.beam([0.772, -0.42, -0.2], [0.665, 0.5, -0.12], 0.036, { ...mid, bevel: 0.007 }); b.beam([0.79, -0.42, 0.42], [0.68, 0.5, 0.4], 0.085, { ...dark, bevel: 0.014 }); b.beam([0.635, 0.5, -0.58], [0.68, 0.5, 0.62], 0.065, { ...dark, bevel: 0.013 });
    b.rod([0.735, -0.26, -0.24], [0.695, 0.1, -0.21], 0.011, { ...yellow, seg: 10 }); for (const y of [[0.735, -0.26, -0.24], [0.695, 0.1, -0.21]]) b.beam(y, [y[0] + 0.03, y[1], y[2] + 0.03], 0.018, { ...steel, bevel: 0.003 }); // grab handle
    // lower wall: pressed panels, conduit, sill light
    for (let i = 0; i < 4; i++) { b.box([0.03, 0.34, 0.27], [0.8, -0.68, -0.52 + i * 0.29], { ...mid, bevel: 0.014, pattern: P.PANEL, uv: 3 }); for (const [y, z] of [[-0.54, -0.11], [-0.54, 0.11], [-0.82, -0.11], [-0.82, 0.11]]) bolt(0.783, y, -0.52 + i * 0.29 + z, [0, 0, H], 0.005); }
    b.box([0.05, 0.34, 1.2], [0.8, -1.05, -0.08], { ...dark, bevel: 0.012 }); b.box([0.016, 0.03, 0.86], [0.768, -0.505, -0.12], { ...cyan, bevel: 0.004 }); b.box([0.03, 0.05, 0.9], [0.782, -0.505, -0.12], { ...dark, bevel: 0.008 });
    hose([[0.765, -0.9, -0.66], [0.765, -0.9, 0.5]], 0.016, steel, 10); hose([[0.765, -0.945, -0.66], [0.765, -0.945, 0.5]], 0.012, { ...rubber, color: 0x5a1a10 }); for (let i = 0; i < 5; i++) b.box([0.05, 0.1, 0.018], [0.772, -0.92, -0.55 + i * 0.25], { ...dark, bevel: 0.004 });

    // side console: stepped body, sloped control deck
    b.box([0.25, 0.3, 0.66], [0.585, -0.6, -0.36], { ...dark, bevel: 0.022 }); b.box([0.258, 0.03, 0.64], [0.583, -0.445, -0.36], { ...yellow, bevel: 0.01 }); b.box([0.215, 0.014, 0.6], [0.58, -0.427, -0.36], { ...mid, bevel: 0.004 }); b.box([0.2, 0.01, 0.23], [0.58, -0.419, -0.23], { ...dark, bevel: 0.003 });
    b.box([0.018, 0.2, 0.5], [0.455, -0.6, -0.36], { ...mid, bevel: 0.006, pattern: P.VENT, uv: 2.4 });
    for (let i = 0; i < 9; i++) key(0.545 + (i % 3) * 0.028, -0.414, -0.16 - ((i / 3) | 0) * 0.026, LED[(i * 2 + (s > 0 ? 1 : 0)) % 9]);
    for (let i = 0; i < 4; i++) toggle(0.65, -0.414, -0.14 - i * 0.033, i % 2 ? 1 : -1, i === 3); for (let i = 0; i < 3; i++) knob(0.66, -0.42, -0.335 - i * 0.045, 0.012, i === 1 ? yellow : dark);
    b.box([0.05, 0.006, 0.12], [0.488, -0.417, -0.2], { ...dark, bevel: 0.002 }); for (const x of [0.476, 0.5]) { b.box([0.004, 0.003, 0.1], [x, -0.4135, -0.2], { ...rubber, bevel: 0 }); b.box([0.014, 0.018, 0.012], [x, -0.405, -0.18 - (x > 0.49 ? 0.03 : 0)], { ...(x > 0.49 ? amber : pale), bevel: 0.003 }); } // sliders
    b.cyl(0.056, 0.012, [0.53, -0.416, -0.465], { ...steel, seg: 28, bevel: 0.003 }); b.cyl(0.048, 0.014, [0.53, -0.4155, -0.465], { ...rubber, seg: 28, bevel: 0.001 }); b.add(lathe([[0.04, 0], [0.044, 0], [0.044, 0.003], [0.04, 0.003], [0.04, 0]], 28), { ...cyan, pos: [0.53, -0.409, -0.465] }); // hologram pad
    // lever quadrant with a boot, at the front of the console
    b.box([0.085, 0.03, 0.12], [0.4, -0.425, -0.605], { ...dark, bevel: 0.008 }); for (let i = 0; i < 4; i++) b.box([0.05 - i * 0.008, 0.012, 0.07 - i * 0.01], [0.4 - i * 0.001, -0.404 + i * 0.011, -0.612 - i * 0.002], { ...rubber, bevel: 0.004 });
    b.rod([0.398, -0.37, -0.618], [0.386, -0.285, -0.645], 0.009, { ...steel, seg: 12 }); b.add(cyl(0.02, 0.058, 18, { bevel: 0.007 }), { ...rubber, pos: [0.383, -0.262, -0.652], rot: [0.25, 0, 0.12] }); for (let i = 0; i < 3; i++) b.add(cyl(0.0212, 0.005, 18, { bevel: 0.0015 }), { ...dark, pos: [0.3855 - i * 0.0018, -0.276 + i * 0.014, -0.6485 - i * 0.0035], rot: [0.25, 0, 0.12] }); b.add(cyl(0.0165, 0.012, 16, { bevel: 0.003 }), { ...yellow, pos: [0.379, -0.231, -0.66], rot: [0.25, 0, 0.12] }); b.add(cyl(0.0085, 0.016, 12, { bevel: 0.002 }), { ...hot, pos: [0.3785, -0.2295, -0.6605], rot: [0.25, 0, 0.12] });
    // instrument pod
    b.group([0.6, -0.262, -0.6325], [-0.25, -0.35, 0], [1, 1, 1], () => {
      b.group([0, 0, 0], [H, 0, 0], [1, 1, 1], () => { b.add(lathe([[0.086, -0.012], [0.108, -0.012], [0.112, 0], [0.112, 0.016], [0.104, 0.024], [0.092, 0.024], [0.084, 0.004], [0.086, -0.012]], 40), steel); b.cyl(0.104, 0.075, [0, -0.05, 0], { ...dark, seg: 28, bevel: 0.016 }); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.39; b.cyl(0.0042, 0.004, [Math.cos(a) * 0.098, 0.025, Math.sin(a) * 0.098], { ...dark, seg: 6, bevel: 0 }); } });
      b.box([0.11, 0.03, 0.03], [0, 0.113, -0.02], { ...dark, bevel: 0.008 }); for (let i = 0; i < 4; i++) b.box([0.016, 0.008, 0.006], [-0.033 + i * 0.022, 0.114, -0.002], { ...[green, amber, hot, cyan][i], bevel: 0.002 });
    });
    b.beam([0.64, -0.46, -0.7], [0.618, -0.3, -0.705], 0.045, { ...dark, bevel: 0.008 });
    b.box([0.19, 0.05, 0.02], [s > 0 ? 0.578 : 0.578, -0.148, -0.648], { ...dark, bevel: 0.006, rot: [-0.2, -0.35, 0] }); // tray for the hand readout

    // seat bolsters, harness and pedals
    b.box([0.09, 0.13, 0.42], [0.235, -0.71, 0.06], { ...leather, bevel: 0.035, rot: [0, 0, -0.12] }); b.box([0.004, 0.004, 0.36], [0.205, -0.644, 0.05], { ...stitch, bevel: 0.0005 });
    b.box([0.1, 0.62, 0.11], [0.25, -0.38, 0.35], { ...leather, bevel: 0.04, rot: [0.1, 0, 0.05] }); b.box([0.045, 0.012, 0.34], [0.11, -0.675, 0.02], { ...rubber, bevel: 0.003, rot: [0.02, 0.18, 0] }); b.box([0.05, 0.016, 0.04], [0.075, -0.672, -0.16], { ...steel, bevel: 0.004 });
    b.box([0.12, 0.015, 0.24], [0.16, -1.1, -0.42], { ...steel, bevel: 0.005, rot: [0.75, 0, 0] }); for (let i = 0; i < 5; i++) b.box([0.105, 0.006, 0.012], [0.16, -1.115 + i * 0.03 + 0.012, -0.39 - i * 0.032], { ...rubber, bevel: 0.001, rot: [0.75, 0, 0] }); b.beam([0.16, -1.16, -0.5], [0.16, -1.0, -0.62], 0.03, { ...yellow, bevel: 0.005 });
    b.box([0.09, 0.02, 0.012], [0.33, -0.97, -0.6], { ...amber, bevel: 0.003 });

    // roof: strip lamp, ribs, padding, overhead hoses
    b.box([0.036, 0.016, 0.7], [0.4, 0.522, 0.02], { ...white, bevel: 0.004 }); b.box([0.062, 0.02, 0.74], [0.4, 0.534, 0.02], { ...dark, bevel: 0.005 });
    b.box([0.17, 0.03, 0.34], [0.535, 0.52, 0.0], { ...leather, bevel: 0.012 }); for (let i = 1; i < 4; i++) b.box([0.166, 0.003, 0.004], [0.535, 0.5042, -0.17 + i * 0.085], { ...stitch, bevel: 0 });
    hose([[0.31, 0.5, -0.5], [0.325, 0.485, -0.2], [0.32, 0.5, 0.1], [0.34, 0.49, 0.56]], 0.0105); hose([[0.288, 0.507, -0.5], [0.3, 0.497, -0.2], [0.296, 0.507, 0.1], [0.31, 0.5, 0.56]], 0.007, { ...rubber, color: 0x5a1a10 }); for (const z of [-0.34, 0, 0.32]) b.box([0.07, 0.034, 0.016], [0.309, 0.506, z], { ...steel, bevel: 0.004 });
    // monitor-arm mount on the header
    b.box([0.1, 0.03, 0.1], [0.52, 0.475, -0.47], { ...yellow, bevel: 0.008 }); for (const [x, z] of [[-0.036, -0.036], [0.036, -0.036], [-0.036, 0.036], [0.036, 0.036]]) bolt(0.52 + x, 0.459, -0.47 + z, [0, 0, 0], 0.005);

    // rear racks
    b.box([0.34, 0.8, 0.16], [0.52, -0.2, 0.62], { ...dark, bevel: 0.016 });
    for (let i = 0; i < 5; i++) { const y = 0.1 - i * 0.145; b.box([0.3, 0.125, 0.03], [0.52, y, 0.535], { ...(i % 2 ? mid : pale), bevel: 0.006, pattern: i === 2 ? P.VENT : 0, uv: 2 }); for (const x of [0.385, 0.655]) b.box([0.01, 0.06, 0.02], [x, y, 0.515], { ...steel, bevel: 0.003 }); if (i !== 2) for (let k = 0; k < 6; k++) b.box([0.014, 0.008, 0.004], [0.43 + k * 0.03, y + 0.03, 0.518], { ...LED[(k + i * 2) % 9], bevel: 0.001 }); if (i % 2) for (let k = 0; k < 4; k++) b.box([0.032, 0.03, 0.006], [0.45 + k * 0.045, y - 0.02, 0.517], { ...rubber, bevel: 0.002 }); }
    hose([[0.4, 0.2, 0.52], [0.3, 0.05, 0.46], [0.29, -0.3, 0.5], [0.38, -0.62, 0.52]], 0.013); hose([[0.45, 0.2, 0.52], [0.27, 0.12, 0.48], [0.25, -0.25, 0.53], [0.34, -0.62, 0.55]], 0.009, { ...rubber, color: 0x1d3f5c });
    if (s < 0) { b.cyl(0.05, 0.3, [0.7, -0.72, 0.36], { ...red, seg: 18, bevel: 0.02 }); b.cyl(0.02, 0.05, [0.7, -0.55, 0.36], { ...steel, seg: 12 }); b.box([0.05, 0.02, 0.07], [0.7, -0.525, 0.345], { ...rubber, bevel: 0.004 }); for (const y of [-0.64, -0.8]) b.cyl(0.0525, 0.018, [0.7, y, 0.36], { ...steel, seg: 18, bevel: 0.002 }); } else { b.box([0.1, 0.2, 0.22], [0.735, -0.7, 0.34], { color: 0xc9cdd0, rough: 0.5, metal: 0, bevel: 0.014 }); b.box([0.006, 0.09, 0.03], [0.683, -0.7, 0.34], { ...red, bevel: 0.001 }); b.box([0.006, 0.03, 0.09], [0.683, -0.7, 0.34], { ...red, bevel: 0.001 }); }

    // outside: this robot's own shoulders and arm mounts
    const armor = { color: 0xc4780c, rough: 0.42, metal: 0.2 };
    b.box([0.42, 0.26, 0.95], [1.1, -0.62, -0.32], { ...armor, bevel: 0.05, top: [0.8, 0.86, -0.02, 0.02] }); b.box([0.26, 0.018, 0.5], [1.08, -0.487, -0.32], { ...dark, pattern: P.VENT, uv: 1.7, bevel: 0.004 }); b.box([0.3, 0.05, 0.1], [1.09, -0.52, -0.77], { ...dark, bevel: 0.012 }); for (let i = 0; i < 3; i++) b.box([0.07, 0.026, 0.02], [1.01 + i * 0.085, -0.52, -0.822], { ...lit(0xfff1d0, 0.9), bevel: 0.004 });
    b.box([0.5, 0.6, 0.7], [1.5, -1.15, 0.4], { ...dark, bevel: 0.08 }); b.add(cyl(0.34, 0.34, 26, { bevel: 0.05 }), { ...armor, pos: [1.72, -1.15, 0.62], rot: [H, 0, 0] }); b.add(cyl(0.24, 0.36, 26, { bevel: 0.02 }), { ...steel, pos: [1.72, -1.15, 0.6], rot: [H, 0, 0] });
    hose([[0.95, -0.72, -0.1], [1.2, -0.86, 0.02], [1.42, -0.92, 0.12]], 0.035, rubber, 10); hose([[0.95, -0.72, 0.06], [1.22, -0.84, 0.16], [1.45, -0.88, 0.2]], 0.025, steel, 10);
  });

  // ---------------------------------------------------------------- overhead switch panel
  b.group([0, 0.468, -0.35], [0.42, 0, 0], [1, -1, 1], () => { // flipped, so its parts point down at the pilot
    b.box([0.46, 0.03, 0.25], [0, -0.012, 0], { ...dark, bevel: 0.01 }); b.box([0.43, 0.006, 0.22], [0, 0.005, 0], { ...mid, bevel: 0.002 });
    for (let i = 0; i < 9; i++) toggle(-0.18 + i * 0.045, 0.008, 0.075, i % 3 ? 1 : -1, i % 4 === 0); for (let i = 0; i < 6; i++) knob(-0.17 + i * 0.034, 0.008, 0.02, 0.011, i % 5 === 2 ? yellow : dark);
    for (let i = 0; i < 12; i++) key(0.06 + (i % 4) * 0.034, 0.008, 0.03 - ((i / 4) | 0) * 0.028, LED[(i * 4 + 1) % 9], 0.022); for (const x of [-0.15, -0.075]) { b.cyl(0.03, 0.01, [x, 0.012, -0.055], { ...steel, seg: 22, bevel: 0.002 }); b.cyl(0.026, 0.012, [x, 0.012, -0.055], { ...dark, seg: 22, bevel: 0.001 }); b.box([0.002, 0.002, 0.022], [x, 0.0192, -0.062], { ...hot, bevel: 0, rot: [0, x * 9, 0] }); }
    b.rod([-0.235, 0.03, -0.1], [-0.235, 0.03, 0.1], 0.006, { ...steel, seg: 8 }); b.rod([0.235, 0.03, -0.1], [0.235, 0.03, 0.1], 0.006, { ...steel, seg: 8 });
  });

  // roof skin, ribs, hatch
  b.box([1.4, 0.04, 1.24], [0, 0.575, 0.05], { ...mid, bevel: 0.01, pattern: P.PANEL, uv: 2.4 }); for (const z of [-0.12, 0.16, 0.44]) b.box([1.32, 0.035, 0.05], [0, 0.545, z], { ...dark, bevel: 0.01 });
  b.add(lathe([[0.17, -0.02], [0.215, -0.02], [0.215, 0.012], [0.17, 0.012], [0.17, -0.02]], 30), { ...yellow, pos: [0, 0.528, 0.16] }); b.cyl(0.165, 0.02, [0, 0.54, 0.16], { ...dark, seg: 30 }); b.add(lathe([[0.075, -0.007], [0.09, -0.007], [0.09, 0.007], [0.075, 0.007], [0.075, -0.007]], 24), { ...red, pos: [0, 0.505, 0.16] }); for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; b.rod([0, 0.51, 0.16], [Math.cos(a) * 0.08, 0.505, 0.16 + Math.sin(a) * 0.08], 0.006, { ...steel, seg: 7 }); }

  // ---------------------------------------------------------------- centre pedestal and main display housing
  b.box([0.42, 0.24, 0.06], [0, -0.545, -0.655], { ...dark, bevel: 0.016, rot: [-0.42, 0, 0] }); b.box([0.4, 0.2, 0.012], [0, -0.538, -0.6205], { ...mid, bevel: 0.004, rot: [-0.42, 0, 0] });
  for (const x of [-0.186, 0.186]) for (const y of [0.085, -0.085]) b.group([0, -0.538, -0.6205], [-0.42, 0, 0], [1, 1, 1], () => b.add(cyl(0.005, 0.005, 6, { bevel: 0.001 }), { ...steel, pos: [x, y, 0.008], rot: [H, 0, 0] }));
  b.group([0, -0.538, -0.6205], [-0.42, 0, 0], [1, 1, 1], () => { for (let i = 0; i < 8; i++) b.box([0.03, 0.013, 0.008], [-0.147 + i * 0.042, -0.0875, 0.007], { ...(i % 3 === 1 ? amber : i % 3 ? pale : cyan), bevel: 0.002 }); });
  b.box([0.26, 0.55, 0.12], [0, -0.92, -0.7], { ...dark, bevel: 0.03 }); b.box([0.2, 0.3, 0.012], [0, -0.88, -0.636], { ...mid, bevel: 0.004, pattern: P.VENT, uv: 2.4 }); hose([[-0.16, -0.62, -0.7], [-0.2, -0.85, -0.66], [-0.17, -1.18, -0.6]], 0.014); hose([[0.16, -0.62, -0.7], [0.2, -0.85, -0.66], [0.17, -1.18, -0.6]], 0.014, { ...rubber, color: 0x1d3f5c });

  // seat, floor, rear bulkhead
  b.box([0.44, 0.1, 0.46], [0, -0.75, 0.08], { ...leather, bevel: 0.035 }); for (let i = 0; i < 4; i++) b.box([0.34, 0.003, 0.004], [0, -0.6985, -0.08 + i * 0.09], { ...stitch, bevel: 0 }); b.box([0.42, 0.72, 0.1], [0, -0.38, 0.4], { ...leather, bevel: 0.035, rot: [0.1, 0, 0] }); b.box([0.28, 0.17, 0.09], [0, 0.07, 0.42], { ...leather, bevel: 0.032 }); b.box([0.36, 0.4, 0.34], [0, -1.0, 0.1], { ...dark, bevel: 0.03 });
  b.box([1.58, 0.04, 1.3], [0, -1.24, 0], { ...dark, bevel: 0.01 }); for (let i = 0; i < 9; i++) b.box([0.5, 0.012, 0.022], [0, -1.213, -0.56 + i * 0.05], { ...steel, bevel: 0.003 }); b.box([1.5, 0.05, 0.05], [0, -1.2, -0.63], { ...yellow, pattern: P.HAZARD, uv: 5, bevel: 0.01 });
  b.box([1.6, 1.9, 0.05], [0, -0.35, 0.72], { ...mid, pattern: P.PANEL, uv: 2, bevel: 0.01 }); b.add(cyl(0.13, 0.05, 30, { bevel: 0.01 }), { ...steel, pos: [0, 0.3, 0.68], rot: [H, 0, 0] }); b.add(cyl(0.1, 0.07, 30, { bevel: 0.004 }), { color: 0xff7a18, emissive: 0.8, pattern: P.EYE, uv: 10, pos: [0, 0.3, 0.675], rot: [-H, 0, 0] });

  // chest deck ahead of the glass, so looking down still shows a robot
  const armor = { color: 0xc4780c, rough: 0.42, metal: 0.2 };
  b.box([1.5, 0.3, 0.7], [0, -0.98, -1.2], { ...armor, bevel: 0.06, top: [0.92, 0.8, 0, 0.05] }); b.box([0.7, 0.04, 0.3], [0, -0.823, -1.2], { ...dark, bevel: 0.01, pattern: P.VENT, uv: 1.5 }); b.box([1.2, 0.02, 0.07], [0, -0.832, -1.42], { ...dark, bevel: 0.003, pattern: P.HAZARD, uv: 3 });
  for (const s of [-1, 1]) { b.box([0.22, 0.05, 0.34], [s * 0.55, -0.826, -1.18], { ...dark, bevel: 0.012 }); for (let i = 0; i < 2; i++) b.add(cyl(0.05, 0.03, 18, { bevel: 0.006 }), { ...lit(0xfff1d0, 0.7), pos: [s * (0.5 + i * 0.12), -0.93, -1.55], rot: [H, 0, 0] }); }
  return b;
}
export const SHELL_EDGE = 0.11; // longest triangle edge while baking; the simplifier later removes every vertex the light does not need
