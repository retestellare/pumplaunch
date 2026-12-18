import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { ADDRESS_RE, proofIsValid } from '../../shared/walletProof.ts';
import {
  BATTLE_SECONDS,
  DAILY_LEVEL_LIMIT,
  DEFEAT_PAYOUT_PERCENT,
  MAX_DIFFICULTY,
  MIN_WIN_SECONDS,
  bossFor,
  defeatPayout,
  liveChangePct,
  publicBoss,
  scaleBoss,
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

// The rate a run's next purse is valued at, and the issuer it is paid in. A run
// saved before the session carried its own price or issuer falls back to the
// listing it was opened on, so an older saved bank can still be pushed on.
async function sessionRate(
  db: any,
  session: any
): Promise<{ price: number | null; issuer: string }> {
  const token = await listedToken(db, session.token_code, session.token_id || '');
  const issuer = String(session.token_issuer || token?.issuer || '');
  if (session.price_xlm > 0) return { price: session.price_xlm, issuer };
  const live = issuer ? await tokenPriceXlm(session.token_code, issuer) : null;
  const listed = Number(token?.price);
  return { price: live || (listed > 0 ? listed : null), issuer };
}

async function fighterRow(db: any, wallet: string, week: string) {
  const found = await db.ArenaLeaderboard.filter({ kind: 'fighter', week_key: week, wallet_address: wallet });
  return rows(found)[0] || null;
}

// Levels beaten in the last 24 hours. Only a cleared level counts: a defeat, a
// timeout, a cash out or a run left saved costs nothing, so the daily allowance
// is five levels — never five losses. The limit is small, so the newest few
// records are enough to know whether the wallet is spent, and when the oldest of
// those levels ages out and frees the next fight.
async function dailyLevels(
  db: any,
  wallet: string
): Promise<{ used: number; resetAt: string | null; difficulty: number }> {
  const DAY = 24 * 60 * 60 * 1000;
  const cutoff = Date.now() - DAY;
  const found = await db.BattleSession.filter(
    { wallet_address: wallet, demo: false, status: { $in: ['between', 'won', 'lost'] } },
    { sort: '-updated_date', limit: 50 }
  );
  // Every cleared level carries its own moment, so a run that spans the window
  // — a saved run picked up the next day — only spends the levels it actually
  // cleared inside it. Five levels are therefore always available again once a
  // day has passed, however long the run itself has been going.
  const stamps: number[] = [];
  for (const s of rows(found)) {
    if (s.demo === true) continue;
    const logged = (Array.isArray(s.levels_at) ? s.levels_at : [])
      .map((t: any) => new Date(t).getTime())
      .filter((t: any) => Number.isFinite(t));
    if (logged.length) {
      stamps.push(...logged);
      continue;
    }
    // A run opened before levels were timestamped: its levels belong to the day
    // the run began, so a run carried over from an earlier day frees today's
    // five instead of spending them all over again.
    const beaten = s.levels_beaten || 0;
    const at = new Date(s.created_at || s.created_date).getTime();
    if (beaten > 0 && Number.isFinite(at)) {
      for (let i = 0; i < beaten; i += 1) stamps.push(at);
    }
  }
  const recent = stamps.filter((t) => t >= cutoff).sort((a, b) => a - b);
  const used = recent.length;
  // The moment enough of the oldest levels age out to free the next fight.
  const resetAt =
    used >= DAILY_LEVEL_LIMIT
      ? new Date(recent[used - DAILY_LEVEL_LIMIT] + DAY).toISOString()
      : null;
  // The day a player is on: one difficulty level for every day they have fought
  // on, so coming back tomorrow meets the same five bosses one step tougher.
  const days = new Set(stamps.map((t) => new Date(t).toISOString().slice(0, 10)));
  const today = new Date().toISOString().slice(0, 10);
  const difficulty = Math.min(
    MAX_DIFFICULTY,
    days.has(today) ? days.size : days.size + 1
  );
  return { used, resetAt, difficulty };
}

// A run left between two bosses waits for its player: it keeps its level and its
// whole bank, and picking it back up costs no daily attempt.
async function savedRun(db: any, wallet: string, difficulty: number) {
  const found = await db.BattleSession.filter(
    { wallet_address: wallet, demo: false, status: 'between' },
    { sort: '-created_date', limit: 1 }
  );
  const session = rows(found)[0];
  if (!session) return null;
  const level = session.boss_level || 1;
  const next = scaleBoss(bossFor(level), difficulty);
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
    can_continue: !atCap,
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
        const first = publicBoss(scaleBoss(bossFor(0), 1));
        return Response.json({
          week,
          defeated: 0,
          boss: first,
          entry_amount: first.entry_xlm,
          levels_limit: DAILY_LEVEL_LIMIT,
          levels_left: DAILY_LEVEL_LIMIT,
          reset_at: null,
          saved_run: null,
        });
      }
      const fighter = await fighterRow(db, wallet, week);
      const defeated = fighter?.bosses_defeated || 0;
      const { used, resetAt, difficulty } = await dailyLevels(db, wallet);
      const onDeck = publicBoss(scaleBoss(bossFor(defeated), difficulty));
      const saved = await savedRun(db, wallet, difficulty);
      return Response.json({
        week,
        defeated,
        boss: onDeck,
        entry_amount: onDeck.entry_xlm,
        battles: fighter?.battles || 0,
        wins: fighter?.wins || 0,
        levels_limit: DAILY_LEVEL_LIMIT,
        levels_used: used,
        levels_left: Math.max(0, DAILY_LEVEL_LIMIT - used),
        reset_at: resetAt,
        // A run can be resumed only while the day still has levels left in it.
        saved_run:
          saved && {
            ...saved,
            can_continue: saved.can_continue && used < DAILY_LEVEL_LIMIT,
          },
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

      // Only levels beaten close the arena: five a day, defeats never count.
      const { used, difficulty } = await dailyLevels(db, wallet);
      if (used >= DAILY_LEVEL_LIMIT) {
        return Response.json(
          {
            error: `Daily limit reached — ${DAILY_LEVEL_LIMIT} levels every 24 hours. Cash out any saved run or come back when the timer ends.`,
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
      const boss = scaleBoss(bossFor(defeated), difficulty);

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
        levels_at: [],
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
      // Five levels a day: the next one waits for the window to roll over.
      const { used, difficulty } = await dailyLevels(db, wallet);
      // The ladder wraps: clearing the fifth level leads back to the first boss,
      // so a run never sits on one name — and each day's crop is a step tougher.
      const boss = scaleBoss(bossFor(beaten), difficulty);
      if (used >= DAILY_LEVEL_LIMIT) {
        return Response.json(
          { error: `Daily limit reached — ${DAILY_LEVEL_LIMIT} levels every 24 hours. Cash out to bank this run.` },
          { status: 429 }
        );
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
      const { price, issuer } = await sessionRate(db, session);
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
        token_issuer: issuer,
        player_hp: 100,
        elapsed_seconds: 0,
        damage_dealt: 0,
      };
      const updated = await db.BattleSession.update(session.id, nextFight);
      return Response.json({
        session: { ...session, ...nextFight, ...(updated || {}) },
        boss: view,
        attack_bonus: session.attack_bonus || 0,
        can_continue: true,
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
      const { difficulty } = await dailyLevels(db, wallet);
      const onDeck =
        session.status === 'between'
          ? scaleBoss(bossFor(session.boss_level || 1), difficulty)
          : null;
      return Response.json({
        session,
        boss: onDeck ? publicBoss(onDeck, session.price_xlm) : null,
        can_continue: !!onDeck && (session.run_bank || 0) < runBankCapTokens(session.price_xlm),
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

    // The clock that counts is the server's: this fight can only have lasted as
    // long as the time since the run was opened or pushed on. A report that
    // outruns the clock was never fought, so it is refused rather than banked.
    const openedAt = Date.parse(session.updated_date || '');
    const serverElapsed = Number.isFinite(openedAt) ? (Date.now() - openedAt) / 1000 : null;
    if (serverElapsed !== null && cleanElapsed > serverElapsed + 5) {
      return Response.json({ error: 'That result arrived faster than the fight could have run' }, { status: 400 });
    }
    const clockRan = serverElapsed === null || serverElapsed >= MIN_WIN_SECONDS - 2;

    const won =
      clockRan &&
      cleanBossHp === 0 &&
      cleanElapsed >= MIN_WIN_SECONDS &&
      cleanDamage >= maxHp;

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
        // The moment this level fell: the daily allowance is a rolling window
        // over these, never a run's lifetime total.
        levels_at: [
          ...(Array.isArray(session.levels_at) ? session.levels_at : []),
          new Date().toISOString(),
        ],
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
    // A win spends one of the day's five levels; once they are gone the run can
    // only be banked, so the panel offers the cash out instead of the ladder.
    const { used, difficulty } = await dailyLevels(db, wallet);
    const atDailyCap = won && used >= DAILY_LEVEL_LIMIT;
    return Response.json({
      session: { ...session, ...patch, ...(updated || {}) },
      boss: won ? publicBoss(scaleBoss(bossFor(beaten), difficulty), session.price_xlm) : null,
      can_continue: won && !atCap && !atDailyCap,
      at_cap: atCap,
      at_daily_cap: atDailyCap,
      levels_left: Math.max(0, DAILY_LEVEL_LIMIT - used),
    });
  } catch (error) {
    return Response.json({ error: error?.message || 'The arena hit a snag' }, { status: 500 });
  }
}