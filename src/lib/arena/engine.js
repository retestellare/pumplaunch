// The fight itself, with no React and no canvas: pure state in, pure state out.
// Boss tuning, damage curves and new moves all change here, and the screen that
// draws it never has to know.

export const ARENA = {
  DURATION: 60,
  ATTACK_COOLDOWN: 0.3,
  PARRY_DURATION: 0.95,
  PARRY_COOLDOWN: 0.5,
  PARRY_CHIP: 0.15,
  WINDUP: 0.8,
  STRIKE_HOLD: 0.35,
  SUPER_METER: 100,
  SUPER_GAIN: 9,
  HIT_GAIN: 7,
  CRIT_CHANCE: 0.16,
};

export function createFight({ boss, attackBonus = 0, playerMaxHp = 100, duration = ARENA.DURATION }) {
  const interval = Math.max(0.7, (boss.interval || 2600) / 1000);
  return {
    boss,
    attackBonus,
    duration,
    time: 0,
    timeLeft: duration,
    playerMaxHp,
    playerHp: playerMaxHp,
    bossMaxHp: boss.hp,
    bossHp: boss.hp,
    special: 0,
    attackCd: 0,
    parryCd: 0,
    parryLeft: 0,
    phase: 'idle',
    phaseLeft: Math.max(0.6, interval - 0.6),
    shake: 0,
    flash: 0,
    superFx: 0,
    slash: 0,
    bossHit: 0,
    playerHit: 0,
    floats: [],
    hits: 0,
    crits: 0,
    damageDealt: 0,
    result: null,
  };
}

function addFloat(f, text, x, y, kind) {
  f.floats.push({ text, x, y, kind, life: 0.9, vy: 34 + Math.random() * 18 });
  if (f.floats.length > 14) f.floats.shift();
}

function endFight(f, result) {
  if (f.result) return;
  f.result = result;
  if (result === 'lost') f.special = Math.min(f.special, ARENA.SUPER_METER - 1);
}

function decay(f, dt) {
  f.shake = Math.max(0, f.shake - dt * 2.6);
  f.flash = Math.max(0, f.flash - dt * 1.4);
  f.superFx = Math.max(0, f.superFx - dt * 1.6);
  f.slash = Math.max(0, f.slash - dt * 4.2);
  f.bossHit = Math.max(0, f.bossHit - dt * 3.4);
  f.playerHit = Math.max(0, f.playerHit - dt * 3.4);
  for (const fl of f.floats) {
    fl.life -= dt;
    fl.y -= fl.vy * dt;
  }
  f.floats = f.floats.filter((fl) => fl.life > 0);
}

// One frame: cooldowns, the boss's telegraph → strike cycle, and the clock.
export function updateFight(f, dt) {
  if (f.result) {
    decay(f, dt);
    return;
  }

  f.time += dt;
  f.timeLeft = Math.max(0, f.duration - f.time);
  f.attackCd = Math.max(0, f.attackCd - dt);
  f.parryCd = Math.max(0, f.parryCd - dt);
  f.parryLeft = Math.max(0, f.parryLeft - dt);
  decay(f, dt);

  const interval = Math.max(0.7, (f.boss.interval || 2600) / 1000);
  f.phaseLeft -= dt;

  if (f.phase === 'idle' && f.phaseLeft <= 0) {
    f.phase = 'windup';
    f.phaseLeft = ARENA.WINDUP;
    f.flash = 1;
  } else if (f.phase === 'windup' && f.phaseLeft <= 0) {
    f.phase = 'strike';
    f.phaseLeft = ARENA.STRIKE_HOLD;

    const blocked = f.parryLeft > 0;
    const raw = f.boss.damage || 10;
    const dmg = blocked ? Math.max(1, Math.round(raw * ARENA.PARRY_CHIP)) : raw;
    f.playerHp = Math.max(0, f.playerHp - dmg);
    f.playerHit = 1;
    f.shake = Math.max(f.shake, blocked ? 0.35 : 0.7);
    f.special = Math.min(ARENA.SUPER_METER, f.special + (blocked ? 12 : ARENA.HIT_GAIN));
    addFloat(f, blocked ? 'BLOCKED' : `-${dmg}`, 0.26, 0.4, blocked ? 'guard' : 'player');
    if (f.playerHp <= 0) endFight(f, 'lost');
  } else if (f.phase === 'strike' && f.phaseLeft <= 0) {
    f.phase = 'idle';
    f.phaseLeft = interval;
  }

  if (!f.result && f.timeLeft <= 0) endFight(f, 'lost');
}

export function playerAttack(f) {
  if (f.result || f.attackCd > 0) return false;
  f.attackCd = ARENA.ATTACK_COOLDOWN;

  const crit = Math.random() < ARENA.CRIT_CHANCE;
  const base = 28 + Math.random() * 8;
  const dmg = Math.round(base * (1 + f.attackBonus) * (crit ? 2 : 1));

  f.bossHp = Math.max(0, f.bossHp - dmg);
  f.damageDealt += dmg;
  f.hits += 1;
  if (crit) f.crits += 1;
  f.special = Math.min(ARENA.SUPER_METER, f.special + ARENA.SUPER_GAIN);
  f.slash = 1;
  f.bossHit = 1;
  f.shake = Math.max(f.shake, crit ? 0.9 : 0.28);
  addFloat(f, `${crit ? 'CRIT ' : ''}${dmg}`, 0.7, 0.42, crit ? 'crit' : 'hit');

  if (f.bossHp <= 0) endFight(f, 'won');
  return true;
}

export function playerParry(f) {
  if (f.result || f.parryCd > 0) return false;
  f.parryLeft = ARENA.PARRY_DURATION;
  f.parryCd = ARENA.PARRY_COOLDOWN;
  addFloat(f, 'GUARD', 0.26, 0.35, 'guard');
  return true;
}

export function playerSuper(f) {
  if (f.result || f.special < ARENA.SUPER_METER) return false;

  const dmg = Math.round((f.bossMaxHp * 0.3 + 60) * (1 + f.attackBonus));
  f.bossHp = Math.max(0, f.bossHp - dmg);
  f.damageDealt += dmg;
  f.hits += 1;
  f.special = 0;
  f.superFx = 1;
  f.shake = 1;
  f.slash = 1;
  f.bossHit = 1;
  addFloat(f, `${dmg}`, 0.7, 0.4, 'super');

  if (f.bossHp <= 0) endFight(f, 'won');
  return true;
}

// What the server is told: only what the fight actually did.
export function fightSummary(f) {
  return {
    result: f.result,
    bossHp: Math.max(0, Math.round(f.bossHp)),
    playerHp: Math.max(0, Math.round(f.playerHp)),
    elapsed: Math.min(f.duration, Math.round(f.time * 10) / 10),
    damage: Math.round(f.damageDealt),
    hits: f.hits,
    crits: f.crits,
  };
}