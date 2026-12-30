// Development only. Plays through the real WebXR path: poses the emulated Quest 3's hands and head like a person would.
import * as THREE from 'three/webgpu';
import { ORIENT } from './xr/input.js';

export function player(robo) {
  const D = window.__device, g = robo.game, hands = ['left', 'right'].map((n) => D.hands[n]);
  const cur = [0, 1].map((i) => ({ p: new THREE.Vector3(i ? 0.18 : -0.18, -0.35, -0.3), q: ORIENT.rest(i ? 1 : -1, new THREE.Quaternion()), pose: 'open' }));
  const seat = new THREE.Vector3(0.3, 1.25, 0.4), head = new THREE.Vector3(); // seat: where calibration put the cockpit eye point
  const put = () => {
    D.position.set(seat.x + head.x, seat.y + head.y, seat.z + head.z);
    cur.forEach((c, i) => { if (hands[i].poseId !== c.pose) hands[i].poseId = c.pose; hands[i].setPin({ anchor: 'wrist', target: [c.p.x + seat.x, c.p.y + seat.y, c.p.z + seat.z], wristRotation: [c.q.x, c.q.y, c.q.z, c.q.w] }); });
  };
  const frame = () => new Promise(requestAnimationFrame);
  const wait = async (s, until) => { const t = performance.now(); while (performance.now() - t < s * 1000) { await frame(); put(); if (until?.()) return true; } return !until; };
  /** to: {l:[x,y,z], r:[x,y,z], lo, ro: orientation name, lp, rp: pose id, head:[x,y,z]} */
  const move = async (to, secs = 0.3) => {
    const from = cur.map((c) => ({ p: c.p.clone(), q: c.q.clone() })), h0 = head.clone(), t0 = performance.now();
    const tp = [to.l, to.r], tq = [to.lo, to.ro].map((o, i) => (o ? ORIENT[o](i ? 1 : -1, new THREE.Quaternion()) : null));
    if (to.lp) cur[0].pose = to.lp; if (to.rp) cur[1].pose = to.rp;
    for (let k = 0; k < 1;) {
      await frame(); k = Math.min(1, (performance.now() - t0) / 1000 / secs); const e = k * k * (3 - 2 * k);
      cur.forEach((c, i) => { if (tp[i]) c.p.lerpVectors(from[i].p, new THREE.Vector3(...tp[i]), e); if (tq[i]) c.q.slerpQuaternions(from[i].q, tq[i], e); });
      if (to.head) head.lerpVectors(h0, new THREE.Vector3(...to.head), e); put();
    }
  };
  const rest = (s = 0.25) => move({ l: [-0.16, -0.33, -0.3], r: [0.16, -0.33, -0.3], lo: 'fistForward', ro: 'fistForward', lp: 'fist', rp: 'fist' }, s);
  const act = {
    palms: () => move({ l: [-0.15, -0.2, -0.4], r: [0.15, -0.2, -0.4], lo: 'palmForward', ro: 'palmForward', lp: 'open', rp: 'open' }, 0.4),
    punch: async (i, x = 0.05, y = -0.16) => { const k = i ? 'r' : 'l'; await move({ [k]: [i ? x : -x, y, -0.64] }, 0.17); await move({ [k]: [i ? 0.16 : -0.16, -0.33, -0.3] }, 0.25); },
    guard: (s = 0.15) => move({ l: [-0.13, -0.18, -0.28], r: [0.13, -0.18, -0.28], lo: 'guard', ro: 'guard', lp: 'fist', rp: 'fist' }, s),
    blast: async () => { await move({ r: [0.15, -0.2, -0.32], ro: 'palmForward', rp: 'open' }, 0.3); await wait(0.75); await move({ r: [0.12, -0.16, -0.55] }, 0.16); await wait(0.5); },
    poke: async (button) => { // press a cockpit button with the index finger
      const p = button.group.position, n = new THREE.Vector3(0, 0, 1).applyQuaternion(button.group.quaternion);
      const tip = (d) => { cur[1].pose = 'finger-gun'; const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.2, 0, 0)); cur[1].q.copy(q); const off = tipOffset(q); return p.clone().addScaledVector(n, d).sub(off).toArray(); };
      cur[1].pose = 'finger-gun'; await wait(0.15); await move({ r: tip(0.09) }, 0.3); await move({ r: tip(-0.02) }, 0.2); await wait(0.1); await move({ r: tip(0.12) }, 0.2);
    },
  };
  const tipOffset = () => { const h = g.input.hands[1]; return h.pos[9].clone().sub(h.pos[0]); };
  return { D, g, cur, head, seat, wait, move, rest, act, put };
}
