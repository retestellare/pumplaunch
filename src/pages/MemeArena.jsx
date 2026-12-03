import { useCallback, useEffect, useState } from 'react';
import { Swords, Play, Info, Loader2 } from 'lucide-react';
import PageLayout from '@/components/PageLayout';
import WalletButton from '@/components/WalletButton';
import ArenaTokenList from '@/components/arena/ArenaTokenList';
import BossCard from '@/components/arena/BossCard';
import BonusChips from '@/components/arena/BonusChips';
import ArenaBattle from '@/components/arena/ArenaBattle';
import ArenaResult from '@/components/arena/ArenaResult';
import ArenaLeaderboard from '@/components/arena/ArenaLeaderboard';
import { useWallet } from '@/lib/wallet';
import { useRefreshTick } from '@/lib/appRefresh';
import { toast } from '@/components/ui/use-toast';
import { enrichArenaTokens, loadArenaTokens } from '@/lib/arena/tokens';
import { arenaStatus, claimBattleReward, finishBattle, startBattle } from '@/lib/arena/api';
import { loadArenaLeaderboard } from '@/lib/arena/leaderboard';
import { ENTRY_COST, FALLBACK_BOSS } from '@/lib/arena/bosses';

export default function MemeArena() {
  const { wallet } = useWallet();
  const tick = useRefreshTick();

  const [tokens, setTokens] = useState([]);
  const [loadingTokens, setLoadingTokens] = useState(true);
  const [selectedKey, setSelectedKey] = useState(null);
  const [status, setStatus] = useState({ boss: FALLBACK_BOSS, defeated: 0, entry_amount: ENTRY_COST });
  const [board, setBoard] = useState({ fighters: [], tokens: [] });

  const [phase, setPhase] = useState('select');
  const [run, setRun] = useState(null);
  const [result, setResult] = useState(null);
  const [starting, setStarting] = useState(false);
  const [claiming, setClaiming] = useState(false);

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
        enrichArenaTokens(rows, (key, change) => {
          if (!alive) return;
          setTokens((prev) => prev.map((t) => (t.key === key ? { ...t, change_24h: change } : t)));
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
  const entry = status.entry_amount || ENTRY_COST;

  const start = async (demo) => {
    if (!selected) return;
    if (demo) {
      setRun({ demo: true, token: selected, boss: status.boss, attackBonus: 0, session: null });
      setResult(null);
      setPhase('battle');
      return;
    }
    if (!wallet?.address) {
      toast({ title: 'Connect a wallet', description: 'A tracked battle is recorded against your wallet.' });
      return;
    }
    setStarting(true);
    try {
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
    }
  };

  // The server decides the outcome; this only reports what the fight did.
  const record = async (summary) => {
    if (!run?.session) return;
    setResult((r) => (r ? { ...r, recording: true, error: null } : r));
    try {
      const data = await finishBattle({ wallet: wallet.address, sessionId: run.session.id, summary });
      setResult((r) =>
        r
          ? {
              ...r,
              recording: false,
              session: data.session,
              reward: data.session.reward_amount,
              rewardStatus: data.session.reward_status,
            }
          : r
      );
      refreshStatus();
      refreshBoard();
    } catch (e) {
      setResult((r) => (r ? { ...r, recording: false, error: e.message } : r));
    }
  };

  const finish = (summary) => {
    if (!run) return;
    setResult({
      ...summary,
      demo: run.demo,
      token: run.token,
      boss: run.boss,
      reward: run.boss.prize,
      rewardStatus: 'none',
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

  const claim = async () => {
    if (!result?.session) return;
    setClaiming(true);
    try {
      const data = await claimBattleReward({ wallet: wallet.address, sessionId: result.session.id });
      setResult((r) =>
        r
          ? { ...r, session: data.session, rewardStatus: data.session.reward_status, claimError: null }
          : r
      );
      toast({
        title: 'Reward claimed',
        description: 'Recorded in the arena — no on-chain payout in this MVP.',
      });
    } catch (e) {
      setResult((r) => (r ? { ...r, claimError: e.message } : r));
    } finally {
      setClaiming(false);
    }
  };

  const reset = () => {
    setPhase('select');
    setRun(null);
    setResult(null);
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

        <BossCard boss={status.boss} defeated={status.defeated || 0} />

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

        <div className="space-y-2">
          <button
            onClick={() => start(false)}
            disabled={!selected || starting}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#10B981] text-[13px] font-black uppercase tracking-[.08em] text-[#04100b] shadow-[0_0_24px_rgba(16,185,129,.35)] transition active:scale-[0.99] disabled:opacity-50"
          >
            {starting ? <Loader2 size={18} className="animate-spin" /> : <Swords size={18} />}
            {starting ? 'Preparing fight…' : `Fight · ${entry} ${selected?.symbol || 'tokens'}`}
          </button>
          <button
            onClick={() => start(true)}
            disabled={!selected}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-[#1B2620] bg-[#0E1411] text-[12px] font-bold uppercase tracking-[.08em] text-white/75 transition active:scale-[0.99] disabled:opacity-50"
          >
            <Play size={15} /> Free demo
          </button>
          <p className="text-center text-[10px] text-white/25">
            Ranked fights ask your wallet to sign a free message once a week.
          </p>
        </div>

        <ArenaLeaderboard fighters={board.fighters} tokens={board.tokens} walletAddress={wallet?.address} />

        <p className="flex items-start gap-1.5 pb-2 text-[10px] leading-relaxed text-white/30">
          <Info size={12} className="mt-0.5 shrink-0" />
          Tracked MVP: entry cost and prizes are recorded in the arena only. No tokens are charged or paid out
          on-chain.
        </p>
      </div>
    </PageLayout>
  );
}