import test from 'node:test';
import assert from 'node:assert/strict';
import { punchDamage, resolveIncoming, pickWeighted, OPPONENTS, ATTACKS, fightScore } from '../src/game/combat.js';

const base = { attack: 'jabL', baseDamage: 10, guard: false, guardAge: 9, leanX: 0, duckY: 0, leanThreshold: 0.13, duckThreshold: -0.15 };

test('harder punches, head shots, combos and stuns all hurt more; blocks hurt less', () => {
  assert.ok(punchDamage(3, 'torso') > punchDamage(1, 'torso'));
  assert.ok(punchDamage(2, 'head') > punchDamage(2, 'torso'));
  assert.ok(punchDamage(2, 'torso', 6) > punchDamage(2, 'torso', 0));
  assert.ok(punchDamage(2, 'torso', 0, false, true) > punchDamage(2, 'torso'));
  assert.ok(punchDamage(2, 'torso', 0, true) < punchDamage(2, 'torso') * 0.2);
});
test('incoming: hit, block, parry, dodge', () => {
  assert.deepEqual(resolveIncoming(base), { result: 'hit', damage: 10 });
  assert.equal(resolveIncoming({ ...base, guard: true }).result, 'block');
  assert.ok(resolveIncoming({ ...base, guard: true }).damage < 2);
  assert.equal(resolveIncoming({ ...base, guard: true, guardAge: 0.1 }).result, 'parry');
  assert.equal(resolveIncoming({ ...base, leanX: -0.2 }).result, 'dodge');
  assert.equal(resolveIncoming({ ...base, attack: 'hookL', leanX: 0.2 }).result, 'hit');
  assert.equal(resolveIncoming({ ...base, attack: 'hookL', duckY: -0.2 }).result, 'dodge');
  assert.equal(resolveIncoming({ ...base, attack: 'slam', guard: true, guardAge: 0.1 }).result, 'block');
});
test('every opponent only uses defined attacks and gets harder', () => {
  OPPONENTS.forEach((o, i) => {
    for (const a of Object.keys(o.attacks)) assert.ok(ATTACKS[a], a);
    if (i) { assert.ok(o.hp > OPPONENTS[i - 1].hp); assert.ok(o.windup < OPPONENTS[i - 1].windup); }
  });
});
test('weighted pick covers the range', () => {
  assert.equal(pickWeighted({ a: 1, b: 1 }, 0), 'a');
  assert.equal(pickWeighted({ a: 1, b: 1 }, 0.99), 'b');
  assert.equal(pickWeighted({ a: 1, b: 1 }, 1), 'b');
});
test('score rewards health and speed', () => {
  assert.ok(fightScore({ hpLeft: 90, seconds: 40, maxCombo: 5, parries: 1 }) > fightScore({ hpLeft: 10, seconds: 110, maxCombo: 1, parries: 0 }));
});
