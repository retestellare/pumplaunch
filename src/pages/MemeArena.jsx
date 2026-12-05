import { useCallback, useEffect, useState } from 'react';
import { Swords, Play, Info, Loader2, Coins } from 'lucide-react';
import PageLayout from '@/components/PageLayout';
import WalletButton from '@/components/WalletButton';
import ArenaTokenList from '@/components/arena/ArenaTokenList';
import BossCard from '@/components/arena/BossCard';
import BonusChips from '@/components/arena/BonusChips';
import ArenaBattle from '@/components/arena/ArenaBattle';
import ArenaRunPanel from '@/components/arena/ArenaRunPanel';
import ArenaDailyRuns from '@/components/arena/ArenaDailyRuns';
import ArenaSavedRun from '@/components/arena/ArenaSavedRun';
import ArenaShareCards from '@/components/arena/ArenaShareCards';
import ArenaResult from '@/components/arena/ArenaResult';
import ArenaLeaderboard from '@/components/arena/ArenaLeaderboard';
import { useWallet } from '@/lib/wallet';
import { useRefreshTick } from '@/lib/appRefresh';
import { toast } from '@/components/ui/use-toast';
import { enrichArenaTokens, loadArenaTokens } from '@/lib/arena/tokens';
import {
  arenaStatus,
  cashOutRun,
  claimBattleReward,
  continueRun,
  finishBattle,
  startBattle,
} from '@/lib/arena/api';
import { loadArenaLeaderboard } from '@/lib/arena/leaderboard';
import { fmtAmount } from '@/lib/arena/format';
import { ENTRY_XLM, FALLBACK_BOSS, tokensForXlm } from '@/lib/arena/bosses';

export default function MemeArena() {
  const { wallet } = useWallet();
  const tick = useRefreshTick();

  const [tokens, setTokens] = useState([]);
  const [loadingTokens, setLoadingTokens] = useState(true);
  const [selectedKey, setSelectedKey] = useState(null);
  const [status, setStatus] = useState({ boss: FALLBACK_BOSS, defeated: 0, entry_amount: ENTRY_XLM, levels_left: 5, levels_limit: 5 });
  const [board, setBoard] = useState({ fighters: [], tokens: [] });

  const [phase, setPhase] = useState('select');
  const [run, setRun] = useState(null);
  const [result, setResult] = useState(null);
  const [starting, setStarting] = useState(false);
  const [stage, setStage] = useState(null);
  const [claiming, setClaiming] = useState(false);
  const [cashing, setCashing] = useState(false);

  // The roster is the app's own listings; the wallet only supplies balances, so
  // the list paints as soon as the listings land and the live 24h readings
  // stream in behind it.
  useEffect(() => {
    let alive = true;
    setLoadingTokens(true);
    loadArenaTokens(wallet?.address)
      .then((rows) => {
        if (!alive) return;
        setTokens(rows);
        setSelectedKey((key) => (rows.some((r) => r.key === key) ? key : rows[0]?.key || null));
        setLoadingTokens(false);
        enrichArenaTokens(rows, (key, patch) => {
          if (!alive) return;
          setTokens((prev) =>
            prev.map((t) =>
              t.key === key
                ? {
                    ...t,
                    price: patch.price > 0 ? patch.price : t.price,
                    change_24h: patch.change24h ?? t.change_24h,
                  }
                : t
            )
          );
        });
      })
      .catch(() => {
        if (!alive) return;
        setTokens([]);
        setLoadingTokens(false);
      });
    return () => {
      alive = false;
    };
  }, [wallet?.address, tick]);

  const refreshStatus = useCallback(() => {
    arenaStatus(wallet?.address).then(setStatus).catch(() => {});
  }, [wallet?.address]);

  const refreshBoard = useCallback(() => {
    loadArenaLeaderboard().then(setBoard).catch(() => {});
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus, tick]);

  useEffect(() => {
    refreshBoard();
  }, [refreshBoard, tick]);

  const selected = tokens.find((t) => t.key === selectedKey) || tokens[0] || null;
  const heldCount = tokens.filter((t) => t.balance > 0).length;
  // What the 0.001 XLM a fight is valued at comes to in the chosen fighter.
  const entryEquivalent = selected?.price > 0 ? tokensForXlm(ENTRY_XLM, selected.price) : 0;
  const levelsLeft = status.levels_left ?? 5;
  const levelsLimit = status.levels_limit ?? 5;
  const outOfLevels = levelsLeft <= 0;
  const saved = status.saved_run || null;
  const savedToken =
    tokens.find((t) => t.asset_code === saved?.token_code) ||
    (saved ? { symbol: saved.token_code, asset_code: saved.token_code } : null);

  const start = async (demo) => {
    if (!selected) return;
    if (demo) {
      setRun({ demo: true, token: selected, boss: status.boss, attackBonus: 0, session: null });
      setResult(null);
      setPhase('battle');
      return;
    }
    if (!wallet?.address) {
      toast({ title: 'Connect a wallet', description: 'Your run is recorded against your wallet.' });
      return;
    }

    setStarting(true);
    try {
      // Free entry: nothing leaves the wallet, so the run opens straight away.
      setStage('Opening the run…');
      const data = await startBattle({ wallet: wallet.address, token: selected });
      setRun({
        demo: false,
        token: selected,
        boss: data.boss,
        attackBonus: data.attack_bonus || 0,
        session: data.session,
      });
      setResult(null);
      setPhase('battle');
    } catch (e) {
      toast({ variant: 'destructive', title: 'Could not start the fight', description: e.message });
    } finally {
      setStarting(false);
      setStage(null);
    }
  };

  // The server decides the outcome; this only reports what the fight did.
  const record = async (summary) => {
    if (!run?.session) return;
    setResult((r) => (r ? { ...r, recording: true, error: null } : r));
    try {
      const data = await finishBattle({ wallet: wallet.address, sessionId: run.session.id, summary });
      const closed = data.session;
      refreshStatus();
      refreshBoard();
      // A win leaves the run open: the bank now waits on cash out or continue.
      if (closed.status === 'between') {
        setRun((r) =>
          r
            ? {
                ...r,
                session: closed,
                boss: data.boss || r.boss,
                nextBoss: data.boss,
                canContinue: !!data.can_continue,
                atCap: !!data.at_cap,
                atDailyCap: !!data.at_daily_cap,
              }
            : r
        );
        setPhase('between');
        return;
      }
      setResult((r) =>
        r
          ? {
              ...r,
              recording: false,
              session: closed,
              reward: closed.reward_amount || 0,
              rewardStatus: closed.reward_status,
              runBank: closed.run_bank || 0,
              levels: closed.levels_beaten || 0,
              payoutPercent: closed.payout_percent || 0,
            }
          : r
      );
    } catch (e) {
      setResult((r) => (r ? { ...r, recording: false, error: e.message } : r));
    }
  };

  const finish = (summary) => {
    if (!run) return;
    setResult({
      ...summary,
      demo: run.demo,
      kind: summary.result === 'won' ? 'won' : 'lost',
      token: run.token,
      boss: run.boss,
      reward: 0,
      rewardStatus: 'none',
      runBank: run.session ? run.session.run_bank || 0 : null,
      levels: run.session ? run.session.levels_beaten || 0 : null,
      payoutPercent: 0,
      session: run.session,
      recording: !run.demo,
      error: null,
      claimError: null,
    });
    setPhase('result');
    if (!run.demo) record(summary);
  };

  const retryRecord = () => {
    if (!result) return;
    record({
      bossHp: result.bossHp,
      playerHp: result.playerHp,
      elapsed: result.elapsed,
      damage: result.damage,
    });
  };

  const claim = async (sessionId) => {
    const id = typeof sessionId === 'string' ? sessionId : result?.session?.id;
    if (!id) return;
    setClaiming(true);
    try {
      const data = await claimBattleReward({ wallet: wallet.address, sessionId: id });
      setResult((r) =>
        r
          ? {
              ...r,
              session: data.session || r.session,
              rewardStatus: data.session?.reward_status || r.rewardStatus,
              rewardTx: data.reward?.tx_hash || r.rewardTx,
              claimError: null,
            }
          : r
      );
      if (data.pending) {
        toast({ title: 'Payout in flight', description: data.message });
      } else {
        toast({
          title: 'Payout sent',
          description: `${fmtAmount(data.reward?.amount || 0)} ${
            data.reward?.token_code || ''
          } is on its way to your wallet.`,
        });
      }
    } catch (e) {
      setResult((r) => (r ? { ...r, claimError: e.message } : r));
    } finally {
      setClaiming(false);
    }
  };

  // Same run, next boss: the bank carries over untouched.
  const nextLevel = async () => {
    if (!run?.session) return;
    setStarting(true);
    try {
      const data = await continueRun({ wallet: wallet.address, sessionId: run.session.id });
      setRun((r) => ({
        ...r,
        session: data.session,
        boss: data.boss,
        nextBoss: null,
        canContinue: false,
        atCap: false,
      }));
      setResult(null);
      refreshStatus();
      setPhase('battle');
    } catch (e) {
      toast({ variant: 'destructive', title: 'Could not start the next level', description: e.message });
    } finally {
      setStarting(false);
    }
  };

  // Take the whole bank, close the run, then claim what it is worth.
  const closeRun = async (session, token, boss) => {
    if (!session?.id) return;
    setCashing(true);
    try {
      const data = await cashOutRun({ wallet: wallet.address, sessionId: session.id });
      const closed = data.session;
      setRun({ demo: false, token, boss, session: closed });
      setResult({
        result: 'won',
        kind: 'cashed',
        demo: false,
        token,
        boss,
        damage: closed.damage_dealt || 0,
        crits: 0,
        elapsed: closed.elapsed_seconds || 0,
        session: closed,
        reward: closed.reward_amount || 0,
        rewardStatus: closed.reward_status,
        runBank: closed.run_bank || 0,
        levels: closed.levels_beaten || 0,
        payoutPercent: closed.payout_percent || 0,
        recording: false,
        error: null,
        claimError: null,
      });
      setPhase('result');
      refreshStatus();
      refreshBoard();
      await claim(closed.id);
    } catch (e) {
      toast({ variant: 'destructive', title: 'Could not cash out', description: e.message });
    } finally {
      setCashing(false);
    }
  };

  const cashOut = () => {
    if (!run?.session) return;
    closeRun(run.session, run.token, run.boss);
  };

  // Picking a saved run back up continues the very same run: no new attempt.
  const resumeSaved = async () => {
    if (!saved || !wallet?.address) return;
    setStarting(true);
    try {
      const data = await continueRun({ wallet: wallet.address, sessionId: saved.id });
      setRun({
        demo: false,
        token: savedToken,
        boss: data.boss,
        attackBonus: data.attack_bonus || 0,
        session: data.session,
      });
      setResult(null);
      refreshStatus();
      setPhase('battle');
    } catch (e) {
      toast({ variant: 'destructive', title: 'Could not resume the run', description: e.message });
    } finally {
      setStarting(false);
    }
  };

  const cashOutSaved = () => {
    if (!saved) return;
    closeRun({ id: saved.id }, savedToken, null);
  };

  // Leaving the run open keeps it on the server exactly where it stands.
  const saveForLater = () => {
    const s = run?.session;
    if (s) {
      setStatus((prev) => ({
        ...prev,
        saved_run: {
          id: s.id,
          token_code: s.token_code,
          token_id: s.token_id || '',
          boss_level: s.boss_level || 1,
          run_bank: s.run_bank || 0,
          levels_beaten: s.levels_beaten || 0,
          next_boss: run.nextBoss || null,
          can_continue: !!run.canContinue,
          at_cap: !!run.atCap,
        },
      }));
    }
    setRun(null);
    setResult(null);
    setPhase('select');
    refreshStatus();
    toast({ title: 'Run saved', description: 'Your bank stays banked — resume it any time.' });
  };

  const reset = () => {
    setPhase('select');
    setRun(null);
    setResult(null);
    refreshStatus();
  };

  if (phase === 'battle' && run) {
    return (
      <PageLayout title="Meme Arena" rightAction={<WalletButton />}>
        <div className="px-3 pt-3">
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="text-[10px] font-black uppercase tracking-[.16em] text-[#10B981]">
              {run.demo ? 'Free demo' : 'Ranked battle'}
            </span>
            <span className="text-[10px] font-bold text-white/40">Level {run.boss.level}</span>
          </div>
          <ArenaBattle
            key={`${run.session?.id || 'demo'}-${run.boss.level}`}
            boss={run.boss}
            token={run.token}
            attackBonus={run.attackBonus}
            demo={run.demo}
            onFinish={finish}
          />
        </div>
      </PageLayout>
    );
  }

  if (phase === 'between' && run?.session) {
    return (
      <PageLayout title="Meme Arena" rightAction={<WalletButton />}>
        <ArenaRunPanel
          run={run}
          bank={run.session.run_bank || 0}
          levels={run.session.levels_beaten || 0}
          nextBoss={run.nextBoss}
          canContinue={!!run.canContinue}
          atCap={!!run.atCap}
          dailyCap={!!run.atDailyCap || levelsLeft <= 0}
          cashing={cashing}
          onCashOut={cashOut}
          onContinue={nextLevel}
          onSave={saveForLater}
        />
      </PageLayout>
    );
  }

  if (phase === 'result' && result) {
    return (
      <PageLayout title="Meme Arena" rightAction={<WalletButton />}>
        <ArenaResult
          result={result}
          claiming={claiming}
          onClaim={claim}
          onAgain={reset}
          onRetry={retryRecord}
        />
      </PageLayout>
    );
  }

  return (
    <PageLayout title="Meme Arena" rightAction={<WalletButton />}>
      <div className="px-4 pt-4 space-y-4">
        <div className="relative overflow-hidden rounded-2xl border border-[#10B981]/25 bg-gradient-to-br from-[#0F1A15] to-[#0B0F0D] p-4">
          <div className="text-[10px] font-black uppercase tracking-[.22em] text-[#10B981]">Stellar arcade</div>
          <h2 className="mt-1.5 text-[26px] font-black leading-[0.95] tracking-tight">
            FIGHT THE BOSS.
            <br />
            TAKE THE POOL.
          </h2>
          <p className="mt-2 max-w-[75%] text-[11px] text-white/45">
            Pick a token, beat the boss in 60 seconds, bank a tracked reward.
          </p>
          <Swords className="absolute -right-3 -bottom-3 text-[#10B981]/10" size={104} />
        </div>

        <ArenaShareCards />

        <ArenaDailyRuns
          levelsLeft={levelsLeft}
          limit={levelsLimit}
          resetAt={status.reset_at}
          onExpire={refreshStatus}
        />

        <ArenaSavedRun
          saved={saved}
          token={savedToken}
          busy={starting || cashing}
          onResume={resumeSaved}
          onCashOut={cashOutSaved}
        />

        <BossCard boss={status.boss} defeated={status.defeated || 0} token={selected} />

        <section>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-[11px] font-black uppercase tracking-[.18em] text-white/50">
              Choose your fighter
            </h3>
            <span className="text-[10px] text-white/30">{tokens.length} tokens</span>
          </div>
          <ArenaTokenList
            tokens={tokens}
            selectedKey={selected?.key}
            onSelect={setSelectedKey}
            loading={loadingTokens}
          />
        </section>

        <BonusChips holding={heldCount >= 2} trending={(selected?.change_24h || 0) > 0} />

        <div className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 rounded-xl border border-[#1B2620] bg-[#0E1411] px-3 py-2 text-center text-[10px] text-white/45">
          <Coins size={12} className="text-[#10B981]" />
          A fight is valued at <span className="font-black text-white/75">{ENTRY_XLM} XLM</span>
          {entryEquivalent > 0 && (
            <span className="font-black text-[#10B981]">
              ≈ {fmtAmount(entryEquivalent)} ${selected.symbol}
            </span>
          )}
          <span className="text-white/25">· entry is free · run bank caps at 1 XLM</span>
        </div>

        <div className="space-y-2">
          <button
            onClick={() => start(false)}
            disabled={!selected || starting || outOfLevels}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#10B981] text-[13px] font-black uppercase tracking-[.08em] text-[#04100b] shadow-[0_0_24px_rgba(16,185,129,.35)] transition active:scale-[0.99] disabled:opacity-50"
          >
            {starting ? <Loader2 size={18} className="animate-spin" /> : <Swords size={18} />}
            {starting
              ? stage || 'Preparing fight…'
              : outOfLevels
                ? 'All 5 levels used today'
                : `Fight · Level ${status.boss?.level || 1}`}
          </button>
          <button
            onClick={() => start(true)}
            disabled={!selected}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-[#1B2620] bg-[#0E1411] text-[12px] font-bold uppercase tracking-[.08em] text-white/75 transition active:scale-[0.99] disabled:opacity-50"
          >
            <Play size={15} /> Free demo
          </button>
          <p className="text-center text-[10px] text-white/35">
            {outOfLevels
              ? 'New fights unlock as your oldest level ages out — the timer above counts it down. A saved run can still be cashed out.'
              : 'Only levels beaten use the daily allowance — defeats, timeouts and saved runs are free.'}
          </p>
          <p className="text-center text-[10px] text-white/25">
            Entry is free — five levels per 24 hours, and a defeat never takes tokens from you.
          </p>
        </div>

        <ArenaLeaderboard fighters={board.fighters} tokens={board.tokens} walletAddress={wallet?.address} />

        <p className="flex items-start gap-1.5 pb-2 text-[10px] leading-relaxed text-white/30">
          <Info size={12} className="mt-0.5 shrink-0" />
          Stellar mainnet: entering costs nothing and a defeat never takes tokens from you. A run bank pays
          out from the arena pool to your wallet, in the token you fought with.
        </p>
      </div>
    </PageLayout>
  );
}