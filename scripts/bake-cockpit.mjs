// Lights the cockpit offline: sky visibility, soft-shadowed lamps, glowing strips and one bounce, stored per vertex.
// The mesh is lit while finely divided, then simplified with the light as an attribute, so triangles stay only where shape or light changes.
// Tracing is shared between worker threads, using about half of the machine's cores.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import * as THREE from 'three';
import { buildShell, LAMPS, SHELL_EDGE } from './cockpit-shell.mjs';
import { Tracer } from './lib/tracer.mjs';

const b = buildShell(), before = b.triangles; b.subdivide(SHELL_EDGE);
const n = b.pos.length / 3, SAMPLES = 4, RAYS = +(process.env.RAYS || 64), BIAS = 0.004;

if (!isMainThread) {
  const { id, count, shared } = workerData, direct = new Float32Array(shared.direct), lit = new Float32Array(shared.lit), ao = new Float32Array(shared.ao);
  const tracer = new Tracer(b.pos, b.idx), index = b.idx, O = new THREE.Vector3(), P = new THREE.Vector3(), N = new THREE.Vector3(), T = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3();
  let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), start = (i) => { seed = ((i + 1) * 48271) % 2147483647; rnd(); }; // same result however many workers run

  const lamps = () => {
    for (let i = id; i < n; i += count) {
      start(i); P.fromArray(b.pos, i * 3); N.fromArray(b.nor, i * 3); O.copy(P).addScaledVector(N, BIAS);
      for (const l of LAMPS) {
        let sum = 0;
        for (let s = 0; s < SAMPLES; s++) {
          D.set(l.at[0] + (rnd() - 0.5) * 0.05, l.at[1] + (rnd() - 0.5) * 0.02, l.at[2] + ((s + rnd()) / SAMPLES - 0.5) * 0.34).sub(O); const d = D.length(); D.divideScalar(d);
          const nl = D.dot(N); if (nl <= 0) continue;
          if (tracer.cast(O.x, O.y, O.z, D.x, D.y, D.z, d - 0.012, true) < 0) sum += nl / (d * d + 0.012);
        }
        for (let a = 0; a < 3; a++) direct[i * 3 + a] += (sum / SAMPLES) * l.power * l.color[a];
      }
    }
  };
  // One hemisphere gather gives sky visibility, light bounced off lit surfaces and the glow of emissive strips
  const gather = () => {
    for (let i = id; i < n; i += count) {
      start(i); N.fromArray(b.nor, i * 3); T.set(Math.abs(N.y) > 0.9 ? 1 : 0, Math.abs(N.y) > 0.9 ? 0 : 1, 0).cross(N).normalize(); B.crossVectors(N, T); O.fromArray(b.pos, i * 3).addScaledVector(N, BIAS);
      let sky = 0; const turn = rnd() * 6.283; for (let c = 0; c < 3; c++) lit[i * 3 + c] = direct[i * 3 + c];
      for (let k = 0; k < RAYS; k++) {
        const u = (k + 0.5) / RAYS, a = k * 2.399963 + turn, r = Math.sqrt(u); D.copy(N).multiplyScalar(Math.sqrt(1 - u)).addScaledVector(T, r * Math.cos(a)).addScaledVector(B, r * Math.sin(a));
        const h = tracer.cast(O.x, O.y, O.z, D.x, D.y, D.z); if (h < 0) { sky += D.y > -0.12 ? 1 : 0.4; continue; }
        for (let c = 0; c < 3; c++) { let e = 0; for (let v = 0; v < 3; v++) { const j = index[h * 3 + v]; e += b.col[j * 4 + c] * (direct[j * 3 + c] * 0.9 + b.mat[j * 4 + 2] * 1.4); } lit[i * 3 + c] += e / 3 / RAYS; }
      }
      ao[i] = sky / RAYS;
    }
  };
  parentPort.on('message', (m) => { if (m === 'stop') process.exit(0); (m === 'lamps' ? lamps : gather)(); parentPort.postMessage(m); });
} else {
  const { MeshoptSimplifier } = await import('meshoptimizer'), { writeModel } = await import('./lib/mesh.mjs');
  const t0 = performance.now(), log = (...a) => console.log(((performance.now() - t0) / 1000).toFixed(1) + 's', ...a);
  log(`${before} triangles, ${b.triangles} while baking, ${n} vertices`);
  const buf = (k) => new SharedArrayBuffer(n * k * 4), shared = { direct: buf(3), lit: buf(3), ao: buf(1) }, count = Math.max(1, Math.min(10, availableParallelism() >> 1));
  const workers = Array.from({ length: count }, (_, id) => new Worker(new URL(import.meta.url), { workerData: { id, count, shared } }));
  const all = (msg) => Promise.all(workers.map((w) => new Promise((ok, no) => { w.once('message', ok); w.once('error', no); w.postMessage(msg); })));
  await all('lamps'); log('lamps'); await all('gather'); log(`sky and bounce, ${count} workers`); workers.forEach((w) => w.postMessage('stop'));

  const lit = new Float32Array(shared.lit), ao = new Float32Array(shared.ao), pos = new Float32Array(b.pos), attr = new Float32Array(n * 9), mat = [], col = [], pattern = [];
  for (let i = 0; i < n; i++) {
    attr.set([b.nor[i * 3], b.nor[i * 3 + 1], b.nor[i * 3 + 2], Math.sqrt(lit[i * 3]), Math.sqrt(lit[i * 3 + 1]), Math.sqrt(lit[i * 3 + 2]), Math.sqrt(ao[i]), b.uv[i * 2], b.uv[i * 2 + 1]], i * 9);
    for (let a = 0; a < 3; a++) { mat.push(b.mat[i * 4 + a]); col.push(b.col[i * 4 + a]); } pattern.push(b.mat[i * 4 + 3]);
  }
  await MeshoptSimplifier.ready; MeshoptSimplifier.useExperimentalFeatures = true;
  const run = (tris, err) => MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(b.idx), pos, 3, attr, 9, [0.12, 0.12, 0.12, 0.09, 0.09, 0.09, 0.09, 0.002, 0.002], null, tris * 3, err, []);
  if (process.env.SWEEP) for (const e of [0.001, 0.002, 0.004, 0.008, 0.016]) { const [r, got] = run(1000, e); log('error', e, r.length / 3, 'triangles', got.toFixed(4)); }
  const [idx, err] = run(+(process.env.TRIS || 34000), 0.02); log(`simplified to ${idx.length / 3} triangles, error ${err.toFixed(4)}`);
  await writeModel('public/models/cockpit.rwm', [{ mesh: { pos: b.pos, nor: b.nor, uv: b.uv, col, mat, pattern, lit, idx: [...idx] }, ao }]);
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length; log('average light', avg(lit).toFixed(3), 'max', lit.reduce((x, y) => Math.max(x, y), 0).toFixed(2), 'average sky', avg(ao).toFixed(3));
}
