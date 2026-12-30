// Development only. Plays the game through the desktop input in simulated time, so every rule can be checked in seconds.
import { STEPS } from './game/guide.js';

export function driver(robo) {
  const g = robo.game, d = g.input.desk, DT = 1 / 72;
  robo.dev.manual = true;
  const adv = (secs, until) => { const n = Math.ceil(secs / DT); for (let i = 0; i < n; i++) { robo.tick(DT); if (until?.()) return true; } return !until; };
  const hold = (key, secs, until) => { d.keys.add(key); const r = adv(secs, until); d.keys.delete(key); return r; };
  const release = (i) => { d.push[i] = 0; };
  const act = {
    punch: (i, x = 0, y = 0.1) => { d.aim.set(x, y); d.punch[i] = 0; adv(0.45); },
    blast: (i) => { d.keys.add(i ? 'KeyE' : 'KeyQ'); adv(0.95); d.keys.clear(); release(i); adv(0.6); },
    aimAtCar: () => { // points the mouse where the robot hand would reach for the nearest resting car
      const cam = robo.camera, cars = g.cars.cars.filter((c) => c.state === 'rest').map((c) => ({ c, p: g.cars.center(c, new robo.THREE.Vector3()) })).filter((o) => o.p.z < -2).sort((a, b) => Math.abs(a.p.x) + a.p.length() * 0.3 - Math.abs(b.p.x) - b.p.length() * 0.3);
      if (!cars[0]) return null; for (let n = 0; n < 3; n++) { adv(0.15); cam.updateWorldMatrix(true, false); const q = cars[0].p.clone().project(cam); d.aim.set(q.x, q.y); } return cars[0].c;
    },
    grab: () => { d.aim.x = Math.max(-1, Math.min(1, d.aim.x)); d.grab = 0.001; adv(1.6); return !!g.arm[1].car; },
    toss: () => { d.aim.set(0, 0.1); adv(0.35); d.grab = 0; d.throwT = 0; adv(1.6); },
  };
  return { g, d, adv, hold, act };
}

export function playGuide(robo) {
  const { g, d, adv, hold, act } = driver(robo), log = [], G = g.guide;
  const at = (id) => STEPS.findIndex((s) => s.id === id), past = (id) => () => G.i > at(id) || g.state !== 'guide';
  const run = {
    calibrate: () => hold('KeyR', 5, past('calibrate')),
    mirror: () => { for (let i = 0; i < 12 && G.i === at('mirror'); i++) { hold('Space', 0.3); adv(0.3); } adv(2, past('mirror')); },
    cockpit: () => { g.controls.operate('vent'); adv(3, past('cockpit')); },
    punch: () => { for (let i = 0; i < 12 && G.i === at('punch') && !G.finished; i++) act.punch(i % 2); adv(2, past('punch')); },
    guard: () => hold('Space', 14, past('guard')),
    dodge: () => { for (const k of ['KeyA', 'KeyD', 'KeyS']) { hold(k, 0.5); adv(0.3); } adv(2, past('dodge')); },
    throw: () => { for (let n = 0; n < 4 && !g.stats.carHits && G.i === at('throw'); n++) { const c = act.aimAtCar(), held = act.grab(); act.toss(); log.push(`  car ${c ? 'found' : 'none'}, held ${held}, hits ${g.stats.carHits}`); } adv(2, past('throw')); },
    blast: () => { for (let i = 0; i < 5 && !G.finished && G.i === at('blast'); i++) act.blast(i % 2); adv(2, past('blast')); },
    overdrive: () => hold('KeyR', 7, past('overdrive')),
  };
  adv(1);
  Object.entries(run).forEach(([id, f], i) => { if (G.i !== i || g.state !== 'guide') return log.push(`SKIPPED ${id} (at ${G.i} ${g.state})`); f(); const ok = past(id)(); log.push(`${ok ? 'PASS' : 'FAIL'} ${id}  ${JSON.stringify(g.stats)} progress ${G.progress.toFixed(2)}`); if (!ok) G.skip(); });
  d.keys.clear(); log.push('end state ' + g.state);
  return log;
}

/** style: 'idle' does nothing, 'masher' only punches, 'skilled' reads the warnings. Returns one fight's result. */
export function fight(robo, level, style, maxSecs = 200) {
  const { g, d, adv, act } = driver(robo);
  localStorage.setItem('robowar.guideDone', '1');
  if (g.state !== 'menu') { g.paused = false; g.toMenu(); adv(0.5); }
  g.level = level; g.overdrive = 0; g.startFight();
  const dealt = {}, seen = {}; let secs = 0, side = 0, bad = 0;
  adv(12, () => g.state === 'fight');
  const go = (s, u) => { const r = adv(s, u); secs += s; return r; };
  let last = null;
  while (g.state === 'fight' && secs < maxSecs) {
    if (!Number.isFinite(g.enemy.pos.x + g.enemy.world.head.y + g.arm[0].wrist.x + g.arm[1].wrist.z + g.hp)) bad++;
    const T = g.threat; if (T && T !== last) { last = T; seen[T.kind] = (seen[T.kind] || 0) + 1; }
    if (style === 'idle') { go(0.25); continue; }
    if (style === 'skilled' && T && T.dur - T.t < 0.5) {
      const key = T.kind === 'slam' ? 'KeyD' : 'Space';
      d.keys.add(key); go(T.dur - T.t + 0.25); d.keys.clear(); go(0.1); continue;
    }
    if (style === 'skilled' && g.overdrive >= 100) { d.keys.add('KeyR'); go(1.2, () => g.beamT > 0); d.keys.clear(); go(1); continue; }
    if (style === 'skilled' && g.enemy.pos.z < -g.enemy.melee - 2 && g.energy >= 30) { d.keys.add('KeyE'); go(0.7); d.keys.clear(); d.push[1] = 0; go(0.3); continue; }
    if (g.enemy.pos.z > -g.enemy.melee - 1.1) { const i = (side ^= 1); d.aim.set(0, side ? 0.24 : 0.1); d.punch[i] = 0; } go(style === 'masher' ? 0.5 : 0.45);
  }
  const r = { level, style, result: g.state, secs: Math.round(secs), hp: Math.round(g.hp), enemyHp: Math.round(g.enemy.hp), ...g.stats, seen, bad };
  delete r.time; d.keys.clear();
  if (g.state === 'ko') { adv(6, () => g.state === 'won'); r.after = g.state; r.score = g.score; }
  return r;
}

/** Every enemy attack against every defence, plus the special cases. Returns "name: outcome" lines. */
export function scenarios(robo) {
  const { g, d, adv, hold, act } = driver(robo), out = [], e = g.enemy;
  const begin = (lv = 1) => { d.keys.clear(); g.paused = false; g.toMenu(); adv(0.2); g.level = lv; g.startFight(); adv(14, () => g.state === 'fight'); };
  const calm = () => { d.keys.clear(); g.hp = 100; e.hp = e.hpMax; e.to('idle'); e.rest = 99; e.ranged = false; e.wantDist = e.melee; g.threat = null; g.enemyOrb.live = false; adv(1.2); e.rest = 99; e.to('idle'); };
  begin();
  const orig = g.onImpact.bind(g); let last = null; g.onImpact = (k, s) => (last = orig(k, s));
  e.o = { ...e.o, comboMax: 1 };
  for (const kind of ['jabL', 'jabR', 'hookL', 'hookR', 'slam', 'orb']) {
    const row = [];
    for (const [name, key, lead] of [['nothing'], ['guard held', 'Space', 9], ['guard late', 'Space', 0.3], ['lean L', 'KeyA', 9], ['lean R', 'KeyD', 9], ['duck', 'KeyS', 9]]) {
      calm(); last = null; e.startAttack(kind); e.combo = 9; const hp = g.hp;
      const total = () => (g.threat ? g.threat.dur - g.threat.t : 0);
      adv(6, () => { if (key && (lead === 9 || (total() < lead && (kind !== 'orb' || g.enemyOrb.live)))) d.keys.add(key); return last !== null; });
      row.push(`${name}=${last}(-${Math.round((hp - g.hp) * 10) / 10})`);
    }
    out.push(`${kind}: ${row.join('  ')}`);
  }
  calm(); e.wantDist = e.far; e.startAttack('orb'); e.combo = 9; let hp = e.hp; adv(4, () => g.enemyOrb.live && g.enemyOrb.pos.z > -3.6); d.aim.set(0, -0.05); d.punch[1] = 0; adv(1.6); out.push(`orb punched back: deflected ${g.enemyOrb.deflected}, enemy -${(hp - e.hp).toFixed(1)}`);
  calm(); e.startBlock(3); adv(0.5); hp = e.hp; act.punch(0); out.push(`punch into block: enemy -${(hp - e.hp).toFixed(1)} combo ${g.combo}`);
  calm(); e.startBlock(4); adv(0.3); g.energy = 100; hp = e.hp; act.blast(1); out.push(`blast into block: enemy -${(hp - e.hp).toFixed(1)} state ${e.state}`);
  calm(); hp = e.hp; act.punch(1, 0, 0.42); out.push(`high punch: enemy -${(hp - e.hp).toFixed(1)}`);
  calm(); g.pause(); const t0 = g.stats.time, z = e.pos.z; adv(1); out.push(`paused: time moved ${(g.stats.time - t0).toFixed(2)}, enemy moved ${Math.abs(e.pos.z - z).toFixed(3)}`); adv(0.6); g.pressButton(0); adv(0.5); out.push(`resume button: paused ${g.paused}, state ${g.state}`);
  g.pressButton(2); adv(0.6); out.push(`pause button: paused ${g.paused}`); adv(0.6); g.pressButton(1); adv(0.5); out.push(`quit button: ${g.state}, enemy ${e.state}`);
  begin(0); g.hp = 1; e.rest = 0; adv(12, () => g.state === 'lost'); out.push(`last hit: ${g.state}`); adv(1); g.pressButton(0); adv(14, () => g.state === 'fight'); out.push(`rematch: ${g.state} hp ${g.hp} enemy ${e.o.name} ${e.hp}`);
  begin(3); e.hp = 1; act.punch(0); act.punch(1); adv(14, () => g.state === 'won'); out.push(`final win: ${g.state} score ${g.score} best ${g.best} button ${g.btnA.label ?? ''}`);
  g.onImpact = orig; return out;
}

/** Which zone a straight punch hits for a range of mouse heights. */
export function zones(robo) {
  const { g, d, adv, act } = driver(robo), e = g.enemy, res = []; let z = null; const op = g.punch.bind(g); g.punch = (i, zone, at, s) => { z = zone; op(i, zone, at, s); };
  for (const lv of [0, 1, 2, 3]) {
    d.keys.clear(); g.toMenu(); adv(0.3); g.level = lv; g.startFight(); adv(14, () => g.state === 'fight'); e.o = { ...e.o, blockChance: 0 }; const row = [];
    for (let y = -0.4; y <= 0.5; y += 0.06) { g.hp = 100; e.hp = e.hpMax; e.to('idle'); e.rest = 99; d.aim.set(0, y); adv(1); z = null; act.punch(1, 0, y); row.push(y.toFixed(2) + ':' + (z || '-')); }
    res.push(`${e.o.name} ${row.join(' ')}`);
  }
  g.punch = op; return res;
}

/** Freezes the game at a named moment for a screenshot. */
export function moment(robo, name) {
  const { g, d, adv, act } = driver(robo), e = g.enemy;
  const begin = (lv) => { d.keys.clear(); d.grab = 0; g.paused = false; g.toMenu(); adv(0.3); g.level = lv; g.startFight(); adv(14, () => g.state === 'fight'); adv(1.2); e.rest = 99; e.to('idle'); g.threat = null; d.aim.set(0, 0.05); };
  ({
    menu: () => { d.keys.clear(); g.toMenu(); adv(1); },
    enter: () => { g.toMenu(); adv(0.2); g.level = 0; g.startFight(); adv(1.5); },
    punch: () => { begin(1); d.aim.set(0, 0.16); d.punch[1] = 0; adv(0.17); },
    slam: () => { begin(0); e.startAttack('slam'); adv(1.25); },
    hook: () => { begin(2); e.startAttack('hookR'); adv(0.72); },
    guard: () => { begin(2); d.keys.add('Space'); adv(0.5); e.startAttack('jabL'); adv(6, () => g.stats.blocks > 0); adv(0.04); },
    held: () => { begin(1); act.aimAtCar(); act.grab(); d.aim.set(0, 0.05); adv(0.4); },
    crash: () => { begin(1); act.aimAtCar(); act.grab(); d.aim.set(0, 0.1); adv(0.35); d.grab = 0; d.throwT = 0; adv(3, () => g.stats.carHits > 0); adv(0.12); },
    charge: () => { begin(2); d.keys.add('KeyE'); adv(0.9); },
    orb: () => { begin(2); e.wantDist = 8; adv(1.5); e.startAttack('orb'); adv(5, () => g.enemyOrb.live && g.enemyOrb.t > 0.45); },
    beam: () => { begin(2); g.overdrive = 100; d.keys.add('KeyR'); adv(4, () => g.beamT > 0 && g.beamT < 1.7); },
    ko: () => { begin(0); e.hp = 1; act.punch(0); act.punch(1); adv(1.4); },
    won: () => { adv(4, () => g.state === 'won'); adv(0.6); },
    lost: () => { begin(0); g.hp = 1; e.rest = 0; adv(12, () => g.state === 'lost'); adv(1.2); },
  })[name]();
  d.keys.clear(); return `${name}: ${g.state}, enemy ${e.state}`;
}
