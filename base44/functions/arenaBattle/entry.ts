import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { ADDRESS_RE, proofIsValid } from '../../shared/walletProof.ts';
import {
  BOSSES,
  BATTLE_SECONDS,
  DAILY_LOSS_LIMIT,
  DEFEAT_PAYOUT_PERCENT,
  MIN_WIN_SECONDS,
  bossFor,
  defeatPayout,
  liveChangePct,
  publicBoss,
  roundTokens,
  runBankCapTokens,
  runCapTokens,
  tokenPriceXlm,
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

// The listing a fight is bought with: the app's own row, never an asset the
// wallet happens to hold.
async function listedToken(db: any, code: string, id: string) {
  let token = id ? await db.Token.get(id).catch(() => null) : null;
  if (!token) token = rows(await db.Token.filter({ asset_code: code }, '-created_date', 1))[0] || null;
  return token;
}

async function fighterRow(db: any, wallet: string, week: string) {
  const found = await db.ArenaLeaderboard.filter({ kind: 'fighter', week_key: week, wallet_address: wallet });
  return rows(found)[0] || null;
}

// Losses in the last 24 hours. Only a run that ended in defeat counts: wins,
// cash outs and saved runs leave the allowance untouched. The limit is small, so
// the newest few records are enough to know whether the wallet is spent — and
// when the oldest of them frees the next slot again.
async function lossesWindow(
  db: any,
  wallet: string
): Promise<{ used: number; resetAt: string | null }> {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const found = await db.BattleSession.filter(
    { wallet_address: wallet, demo: false, status: 'lost' },
    { sort: '-ended_at', limit: 50 }
  );
  // Only a defeat inside the rolling window spends an allowance. The status is
  // checked again here, so a session that is not a loss — a win, a cash out, a
  // run saved between bosses, a demo, an abandoned fight — can never be counted
  // against the player, whatever the query hands back.
  const recent = rows(found)
    .filter((s: any) => s.status === 'lost' && s.demo !== true)
    .map((s: any) => new Date(s.ended_at || s.created_at || s.created_date).getTime())
    .filter((at: number) => Number.isFinite(at) && at >= cutoff)
    .sort((a: number, b: number) => a - b);
  return {
    used: recent.length,
    resetAt:
      recent.length >= DAILY_LOSS_LIMIT
        ? new Date(recent[0] + 24 * 60 * 60 * 1000).toISOString()
        : null,
  };
}

// A run left between two bosses waits for its player: it keeps its level and its
// whole bank, and picking it back up costs no daily attempt.
async function savedRun(db: any, wallet: string) {
  const found = await db.BattleSession.filter(
    { wallet_address: wallet, demo: false, status: 'between' },
    { sort: '-created_date', limit: 1 }
  );
  const session = rows(found)[0];
  if (!session) return null;
  const level = session.boss_level || 1;
  const next = bossFor(level);
  // A saved bank that already holds the 1 XLM cap cannot climb any further: the
  // only move left is to cash it out and start a fresh run.
  const atCap = (session.run_bank || 0) >= runBankCapTokens(session.price_xlm);
  return {
    id: session.id,
    token_code: session.token_code,
    token_id: session.token_id || '',
    boss_level: level,
    run_bank: session.run_bank || 0,
    levels_beaten: session.levels_beaten || 0,
    next_boss: publicBoss(next),
    can_continue: level < BOSSES.length && !atCap,
    at_cap: atCap,
    saved_at: session.updated_date || session.created_at || null,
  };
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
        const first = publicBoss(bossFor(0));
        return Response.json({
          week,
          defeated: 0,
          boss: first,
          entry_amount: first.entry_xlm,
          losses_left: DAILY_LOSS_LIMIT,
          reset_at: null,
          saved_run: null,
        });
      }
      const fighter = await fighterRow(db, wallet, week);
      const defeated = fighter?.bosses_defeated || 0;
      const onDeck = publicBoss(bossFor(defeated));
      const [{ used, resetAt }, saved] = await Promise.all([
        lossesWindow(db, wallet),
        savedRun(db, wallet),
      ]);
      return Response.json({
        week,
        defeated,
        boss: onDeck,
        entry_amount: onDeck.entry_xlm,
        battles: fighter?.battles || 0,
        wins: fighter?.wins || 0,
        losses_used: used,
        losses_left: Math.max(0, DAILY_LOSS_LIMIT - used),
        reset_at: resetAt,
        saved_run: saved,
      });
    }

    if (
      action !== 'start' &&
      action !== 'finish' &&
      action !== 'continue' &&
      action !== 'cash_out'
    ) {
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

      // Only defeats close the arena: a player who keeps winning may keep going.
      const { used } = await lossesWindow(db, wallet);
      if (used >= DAILY_LOSS_LIMIT) {
        return Response.json(
          {
            error: `Daily loss limit reached — ${DAILY_LOSS_LIMIT} losses every 24 hours. Cash out any saved run or come back when the timer ends.`,
          },
          { status: 429 }
        );
      }

      const tokenId = String(payload?.token_id || '');
      const token = await listedToken(db, tokenCode, tokenId);
      if (!token?.issuer) {
        return Response.json({ error: 'This token is not listed on Stellar Pump yet.' }, { status: 400 });
      }

      const [held, fighter] = await Promise.all([
        heldTokenCount(wallet),
        fighterRow(db, wallet, weekKey()),
      ]);
      const defeated = fighter?.bosses_defeated || 0;
      const boss = bossFor(defeated);

      const change = await liveChangePct(tokenCode, token.issuer);
      const attackBonus = (held >= 2 ? 0.1 : 0) + (change != null && change > 0 ? 0.2 : 0);

      // A run is valued in XLM: the entry is 0.01 XLM and the purse 0.02, held
      // in the fighter's own tokens at its live rate. No rate, no run.
      const price = await tokenPriceXlm(tokenCode, token.issuer);
      if (!price) {
        return Response.json(
          { error: 'This token has no XLM price yet, so a fight cannot be valued in it. Pick another fighter.' },
          { status: 400 }
        );
      }
      const view = publicBoss(boss, price);

      const session = await db.BattleSession.create({
        wallet_address: wallet,
        token_code: tokenCode,
        token_issuer: token.issuer,
        token_id: token?.id || tokenId || '',
        demo: false,
        entry_amount: view.entry,
        boss_level: boss.level,
        boss_name: boss.name,
        boss_max_hp: boss.hp,
        prize_amount: view.prize,
        price_xlm: price,
        attack_bonus: attackBonus,
        status: 'active',
        player_hp: 100,
        boss_hp: boss.hp,
        run_bank: 0,
        levels_beaten: 0,
        payout_percent: 0,
        created_at: new Date().toISOString(),
      });

      return Response.json({
        session,
        boss: view,
        attack_bonus: attackBonus,
        bonuses: { holding: held >= 2, trending: change != null && change > 0 },
      });
    }

    // Every other action works on one run record.
    const sessionId = String(payload?.session_id || '');
    const session = sessionId
      ? await db.BattleSession.get(sessionId).catch(() => null)
      : null;
    if (!session) return Response.json({ error: 'Battle not found' }, { status: 404 });
    if (session.wallet_address !== wallet) {
      return Response.json({ error: 'That battle belongs to another wallet' }, { status: 403 });
    }

    // Push the same run on to the next boss, bank untouched.
    if (action === 'continue') {
      if (session.status !== 'between') {
        return Response.json({ error: 'This run is not waiting on a decision' }, { status: 400 });
      }
      const beaten = session.boss_level || 1;
      if (beaten >= BOSSES.length) {
        return Response.json({ error: 'The ladder is cleared — cash out' }, { status: 400 });
      }
      // The bank holds the whole 1 XLM cap: the run ends here.
      if ((session.run_bank || 0) >= runBankCapTokens(session.price_xlm)) {
        return Response.json(
          { error: 'This run has banked the 1 XLM cap — cash out to bank it and start again from level 1.' },
          { status: 400 }
        );
      }
      // A run opened before this pricing keeps its own level and bank; only the
      // purses it has not won yet are valued the new way.
      const price =
        session.price_xlm > 0
          ? session.price_xlm
          : await tokenPriceXlm(session.token_code, session.token_issuer);
      if (!price) {
        return Response.json(
          { error: 'This token has no XLM price right now, so the next purse cannot be valued. Cash out instead.' },
          { status: 400 }
        );
      }
      const view = publicBoss(boss, price);
      const nextFight = {
        status: 'active',
        boss_level: boss.level,
        boss_name: boss.name,
        boss_max_hp: boss.hp,
        boss_hp: boss.hp,
        prize_amount: view.prize,
        entry_amount: view.entry,
        price_xlm: price,
        player_hp: 100,
        elapsed_seconds: 0,
        damage_dealt: 0,
      };
      const updated = await db.BattleSession.update(session.id, nextFight);
      return Response.json({
        session: { ...session, ...nextFight, ...(updated || {}) },
        boss: view,
        attack_bonus: session.attack_bonus || 0,
        can_continue: boss.level < BOSSES.length,
      });
    }

    // Cash out the whole bank and close the run. The payout is claimed through
    // claimBattleReward like every other reward.
    if (action === 'cash_out') {
      if (session.status !== 'between') {
        return Response.json({ error: 'This run is not waiting on a decision' }, { status: 400 });
      }
      const bank = roundTokens(session.run_bank || 0);
      if (!(bank > 0)) return Response.json({ error: 'The run bank is empty' }, { status: 400 });
      const cashPatch = {
        status: 'won',
        reward_amount: Math.min(bank, runCapTokens(session.price_xlm)),
        reward_status: 'eligible',
        payout_percent: 100,
        ended_at: new Date().toISOString(),
      };
      const updated = await db.BattleSession.update(session.id, cashPatch);
      return Response.json({ session: { ...session, ...cashPatch, ...(updated || {}) } });
    }

    // Closing an already-closed battle answers with what is on record, so a
    // retried request never counts twice.
    if (session.status !== 'active') {
      const onDeck = session.status === 'between' ? bossFor(session.boss_level || 1) : null;
      return Response.json({
        session,
        boss: onDeck ? publicBoss(onDeck, session.price_xlm) : null,
        can_continue:
          !!onDeck &&
          (session.boss_level || 1) < BOSSES.length &&
          (session.run_bank || 0) < runBankCapTokens(session.price_xlm),
      });
    }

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

    const fight = {
      player_hp: Math.max(0, Math.min(100, Math.round(playerHp))),
      boss_hp: cleanBossHp,
      elapsed_seconds: Math.round(cleanElapsed * 10) / 10,
      damage_dealt: cleanDamage,
    };
    const levelsBeaten = session.levels_beaten || 0;
    const bank = session.run_bank || 0;

    // A win banks the purse and leaves the run open: the player either cashes
    // the whole bank out or pushes on to the next boss. A loss ends the run and
    // leaves half the bank claimable — nothing at all if no boss ever fell.
    // The bank tops out at 1 XLM, whatever the fighter is worth: once a win
    // fills it the run stops and the player has to cash out and begin again.
    const bankCap = runBankCapTokens(session.price_xlm);
    let patch: any;
    let atCap = false;
    if (won) {
      const nextBank = Math.min(bankCap, roundTokens(bank + (session.prize_amount || 0)));
      atCap = nextBank >= bankCap;
      patch = {
        ...fight,
        status: 'between',
        run_bank: nextBank,
        levels_beaten: levelsBeaten + 1,
        reward_amount: 0,
        reward_status: 'none',
        payout_percent: 0,
      };
    } else {
      const payout = defeatPayout(bank, levelsBeaten);
      patch = {
        ...fight,
        status: 'lost',
        run_bank: bank,
        levels_beaten: levelsBeaten,
        reward_amount: payout,
        reward_status: payout > 0 ? 'eligible' : 'none',
        payout_percent: payout > 0 ? DEFEAT_PAYOUT_PERCENT : 0,
        ended_at: new Date().toISOString(),
      };
    }
    const updated = await db.BattleSession.update(session.id, patch);

    // The battle is already on record; a ranking hiccup must not undo it.
    try {
      await bumpLeaderboard(db, {
        wallet,
        tokenCode: session.token_code,
        won,
        damage: cleanDamage,
        prize: won ? session.prize_amount || 0 : 0,
      });
    } catch {
      /* the weekly board catches up on the next finished battle */
    }

    const beaten = session.boss_level || 1;
    return Response.json({
      session: { ...session, ...patch, ...(updated || {}) },
      boss: won ? publicBoss(bossFor(beaten), session.price_xlm) : null,
      can_continue: won && !atCap && beaten < BOSSES.length,
      at_cap: atCap,
    });
  } catch (error) {
    return Response.json({ error: error?.message || 'The arena hit a snag' }, { status: 500 });
  }
}