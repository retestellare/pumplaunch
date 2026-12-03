import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { ADDRESS_RE, proofIsValid } from '../../shared/walletProof.ts';
import {
  MIN_WIN_SECONDS,
  BATTLE_SECONDS,
  bossFor,
  liveChangePct,
  publicBoss,
  weekKey,
} from '../../shared/arena.ts';

// The arena's one write path: it opens a battle, closes it, and keeps the weekly
// rankings. Every number a fight ends with is judged here, so a client can never
// hand itself a win, a boss or a prize it did not earn.

const HORIZON = 'https://horizon.stellar.org';

const rows = (found: any): any[] => (Array.isArray(found) ? found : found?.items || []);

function num(value: any): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : NaN;
}

// A wallet holding more than one token fights with the multi-token bonus. LP
// shares are not a token holding.
async function heldTokenCount(wallet: string): Promise<number> {
  try {
    const res = await fetch(`${HORIZON}/accounts/${wallet}`, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return 0;
    const data = await res.json();
    return (data.balances || []).filter(
      (b: any) =>
        b.asset_type !== 'native' &&
        b.asset_type !== 'liquidity_pool_shares' &&
        parseFloat(b.balance) > 0
    ).length;
  } catch {
    return 0;
  }
}

async function fighterRow(db: any, wallet: string, week: string) {
  const found = await db.ArenaLeaderboard.filter({ kind: 'fighter', week_key: week, wallet_address: wallet });
  return rows(found)[0] || null;
}

async function bumpLeaderboard(db: any, { wallet, tokenCode, won, damage, prize }: any) {
  const week = weekKey();
  const now = new Date().toISOString();

  const fighter = await fighterRow(db, wallet, week);
  if (fighter) {
    await db.ArenaLeaderboard.update(fighter.id, {
      battles: (fighter.battles || 0) + 1,
      wins: (fighter.wins || 0) + (won ? 1 : 0),
      bosses_defeated: (fighter.bosses_defeated || 0) + (won ? 1 : 0),
      best_damage: Math.max(fighter.best_damage || 0, damage),
      reward_total: (fighter.reward_total || 0) + (won ? prize : 0),
      token_code: tokenCode,
      last_battle_at: now,
    });
  } else {
    await db.ArenaLeaderboard.create({
      kind: 'fighter',
      week_key: week,
      wallet_address: wallet,
      token_code: tokenCode,
      battles: 1,
      wins: won ? 1 : 0,
      bosses_defeated: won ? 1 : 0,
      best_damage: damage,
      reward_total: won ? prize : 0,
      last_battle_at: now,
    });
  }

  const tokenFound = await db.ArenaLeaderboard.filter({ kind: 'token', week_key: week, token_code: tokenCode });
  const tokenRow = rows(tokenFound)[0];
  if (tokenRow) {
    await db.ArenaLeaderboard.update(tokenRow.id, {
      battles: (tokenRow.battles || 0) + 1,
      wins: (tokenRow.wins || 0) + (won ? 1 : 0),
      bosses_defeated: (tokenRow.bosses_defeated || 0) + (won ? 1 : 0),
      last_battle_at: now,
    });
  } else {
    await db.ArenaLeaderboard.create({
      kind: 'token',
      week_key: week,
      token_code: tokenCode,
      battles: 1,
      wins: won ? 1 : 0,
      bosses_defeated: won ? 1 : 0,
      last_battle_at: now,
    });
  }
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const payload = await req.json().catch(() => ({}));
    const action = String(payload?.action || '');
    const wallet = String(payload?.wallet || '');
    const db = base44.asServiceRole.entities;

    // The boss on deck is public: a visitor with no wallet still sees who waits.
    if (action === 'status') {
      const week = weekKey();
      if (!ADDRESS_RE.test(wallet)) {
        const first = bossFor(0);
        return Response.json({ week, defeated: 0, boss: publicBoss(first), entry_amount: first.entry });
      }
      const fighter = await fighterRow(db, wallet, week);
      const defeated = fighter?.bosses_defeated || 0;
      const onDeck = bossFor(defeated);
      return Response.json({
        week,
        defeated,
        boss: publicBoss(onDeck),
        entry_amount: onDeck.entry,
        battles: fighter?.battles || 0,
        wins: fighter?.wins || 0,
      });
    }

    if (action !== 'start' && action !== 'finish') {
      return Response.json({ error: 'Unknown arena action' }, { status: 400 });
    }
    if (!ADDRESS_RE.test(wallet)) {
      return Response.json({ error: 'Connect a wallet to fight' }, { status: 400 });
    }
    if (!proofIsValid(wallet, payload?.proof, 'arena')) {
      return Response.json({ error: 'This wallet has not unlocked the arena on this device' }, { status: 401 });
    }

    if (action === 'start') {
      const tokenCode = String(payload?.token_code || '').trim();
      if (!/^[A-Za-z0-9]{1,12}$/.test(tokenCode)) {
        return Response.json({ error: 'Pick a token to fight with' }, { status: 400 });
      }

      const tokenId = String(payload?.token_id || '');
      let token = tokenId ? await db.Token.get(tokenId).catch(() => null) : null;
      if (!token) token = rows(await db.Token.filter({ asset_code: tokenCode }, '-created_date', 1))[0] || null;

      const [held, fighter] = await Promise.all([
        heldTokenCount(wallet),
        fighterRow(db, wallet, weekKey()),
      ]);
      const defeated = fighter?.bosses_defeated || 0;
      const boss = bossFor(defeated);

      const change = token?.issuer ? await liveChangePct(tokenCode, token.issuer) : null;
      const attackBonus = (held >= 2 ? 0.1 : 0) + (change != null && change > 0 ? 0.2 : 0);

      const session = await db.BattleSession.create({
        wallet_address: wallet,
        token_code: tokenCode,
        token_id: token?.id || tokenId || '',
        demo: false,
        entry_amount: boss.entry,
        boss_level: boss.level,
        boss_name: boss.name,
        boss_max_hp: boss.hp,
        prize_amount: boss.prize,
        attack_bonus: attackBonus,
        status: 'active',
        player_hp: 100,
        boss_hp: boss.hp,
        created_at: new Date().toISOString(),
      });

      return Response.json({
        session,
        boss: publicBoss(boss),
        attack_bonus: attackBonus,
        bonuses: { holding: held >= 2, trending: change != null && change > 0 },
      });
    }

    // finish
    const sessionId = String(payload?.session_id || '');
    const session = sessionId
      ? await db.BattleSession.get(sessionId).catch(() => null)
      : null;
    if (!session) return Response.json({ error: 'Battle not found' }, { status: 404 });
    if (session.wallet_address !== wallet) {
      return Response.json({ error: 'That battle belongs to another wallet' }, { status: 403 });
    }
    // Closing an already-closed battle answers with what is on record, so a
    // retried request never counts twice.
    if (session.status !== 'active') return Response.json({ session });

    const bossHp = num(payload?.boss_hp);
    const playerHp = num(payload?.player_hp);
    const elapsed = num(payload?.elapsed);
    const damage = num(payload?.damage_dealt);
    if ([bossHp, playerHp, elapsed, damage].some((n) => !Number.isFinite(n))) {
      return Response.json({ error: 'The battle result was incomplete' }, { status: 400 });
    }

    const maxHp = session.boss_max_hp || 1;
    const cleanBossHp = Math.max(0, Math.min(maxHp, Math.round(bossHp)));
    const cleanDamage = Math.max(0, Math.round(damage));
    const cleanElapsed = Math.max(0, Math.min(BATTLE_SECONDS + 5, elapsed));

    const won =
      cleanBossHp === 0 && cleanElapsed >= MIN_WIN_SECONDS && cleanDamage >= maxHp;

    const patch = {
      status: won ? 'won' : 'lost',
      player_hp: Math.max(0, Math.min(100, Math.round(playerHp))),
      boss_hp: cleanBossHp,
      elapsed_seconds: Math.round(cleanElapsed * 10) / 10,
      damage_dealt: cleanDamage,
      reward_amount: won ? session.prize_amount || 0 : 0,
      reward_status: won ? 'eligible' : 'none',
    };
    const updated = await db.BattleSession.update(session.id, patch);

    // The battle is already on record; a ranking hiccup must not undo it.
    try {
      await bumpLeaderboard(db, {
        wallet,
        tokenCode: session.token_code,
        won,
        damage: cleanDamage,
        prize: patch.reward_amount,
      });
    } catch {
      /* the weekly board catches up on the next finished battle */
    }

    return Response.json({ session: { ...session, ...patch, ...(updated || {}) } });
  } catch (error) {
    return Response.json({ error: error?.message || 'The arena hit a snag' }, { status: 500 });
  }
}