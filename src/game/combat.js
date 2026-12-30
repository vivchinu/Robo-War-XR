// Combat rules. Pure functions: every number that decides a fight lives here.

export const PLAYER_MAX_HP = 100;
export const ENERGY_MAX = 100;
export const BLAST_COST = 25;
export const OVERDRIVE_MAX = 100;

/** Power lever positions, front to back. deal: damage given, take: damage received, charge: energy per second. */
export const POWER = [
  { id: 'attack', label: 'ATTACK', deal: 1.25, take: 1.25, charge: 3 },
  { id: 'even', label: 'EVEN', deal: 1, take: 1, charge: 5 },
  { id: 'shield', label: 'SHIELD', deal: 0.8, take: 0.65, charge: 8 },
];
export const VENT = { energy: 40, wait: 20 }; // the vent lever trades a wait for energy
export const HORN_WAIT = 5;

export const OPPONENTS = [
  // poise: damage needed during a wind-up to interrupt it
  {
    id: 'rivet', name: 'RIVET', tagline: 'Dockyard brawler', hp: 220, poise: 26,
    windup: 1.05, rest: [1.5, 2.6], blockChance: 0.18, damage: 9, comboMax: 1,
    attacks: { jabL: 4, jabR: 4, slam: 1.2 },
  },
  {
    id: 'kraken', name: 'KRAKEN', tagline: 'Deep-sea salvager', hp: 320, poise: 36,
    windup: 0.86, rest: [1.1, 2.0], blockChance: 0.32, damage: 11, comboMax: 2,
    attacks: { jabL: 3, jabR: 3, hookL: 2, hookR: 2, slam: 1.5, orb: 1.6 },
  },
  {
    id: 'overlord', name: 'OVERLORD', tagline: 'Gate champion', hp: 420, poise: 46,
    windup: 0.72, rest: [0.8, 1.5], blockChance: 0.42, damage: 13, comboMax: 3,
    attacks: { jabL: 3, jabR: 3, hookL: 2.4, hookR: 2.4, slam: 2, orb: 2.4 },
  },
  {
    id: 'mark5', name: 'MARK 5', tagline: 'Siege walker', hp: 520, poise: 58,
    windup: 0.7, rest: [0.75, 1.4], blockChance: 0.34, damage: 15, comboMax: 3,
    attacks: { jabL: 2, jabR: 2, hookL: 3, hookR: 3, slam: 3, orb: 2 },
  },
];

/** What beats each enemy attack, and how hard it hits relative to the opponent's base damage. */
export const ATTACKS = {
  jabL: { power: 1, dodge: 'lean', blockLeak: 0.12, label: 'BLOCK OR LEAN' },
  jabR: { power: 1, dodge: 'lean', blockLeak: 0.12, label: 'BLOCK OR LEAN' },
  hookL: { power: 1.25, dodge: 'duck', blockLeak: 0.15, label: 'BLOCK OR DUCK' },
  hookR: { power: 1.25, dodge: 'duck', blockLeak: 0.15, label: 'BLOCK OR DUCK' },
  slam: { power: 1.9, dodge: 'lean', blockLeak: 0.45, label: 'LEAN AWAY' },
  orb: { power: 1.3, dodge: 'lean', blockLeak: 0.1, label: 'BLOCK OR PUNCH IT' },
};

export const PARRY_WINDOW = 0.35;

/** speed = real hand speed in m/s (about 1 for a push, 3+ for a hard punch). */
export function punchDamage(speed, zone, combo = 0, blocked = false, stunned = false) {
  const base = 3 + 4.2 * Math.min(1, Math.max(0, (speed - 0.9) / 2.4));
  const zoneMul = zone === 'head' ? 1.6 : 1;
  const comboMul = 1 + Math.min(combo, 8) * 0.06;
  let dmg = base * zoneMul * comboMul * (stunned ? 1.4 : 1);
  if (blocked) dmg *= 0.15;
  return Math.round(dmg * 10) / 10;
}

/** Resolves an enemy strike at the moment of impact. */
export function resolveIncoming({ attack, baseDamage, guard, guardAge, leanX, duckY, leanThreshold, duckThreshold }) {
  const a = ATTACKS[attack];
  const leaned = Math.abs(leanX) >= leanThreshold, ducked = duckY <= duckThreshold;
  if ((a.dodge === 'lean' && leaned) || (a.dodge === 'duck' && ducked)) return { result: 'dodge', damage: 0 };
  const full = baseDamage * a.power;
  if (guard) {
    if (guardAge <= PARRY_WINDOW && attack !== 'slam') return { result: 'parry', damage: 0 };
    return { result: 'block', damage: Math.round(full * a.blockLeak * 10) / 10 };
  }
  return { result: 'hit', damage: Math.round(full * 10) / 10 };
}

export function pickWeighted(weights, rnd = Math.random()) {
  const entries = Object.entries(weights);
  let r = rnd * entries.reduce((s, [, w]) => s + w, 0);
  for (const [k, w] of entries) if ((r -= w) < 0) return k;
  return entries[entries.length - 1][0];
}

export function fightScore({ hpLeft, seconds, maxCombo, parries }) {
  return Math.round(1000 + hpLeft * 20 + Math.max(0, 120 - seconds) * 15 + maxCombo * 60 + parries * 150);
}
