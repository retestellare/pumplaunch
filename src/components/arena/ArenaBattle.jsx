import { useEffect, useRef, useState } from 'react';
import { createFight, fightSummary, playerAttack, playerParry, playerSuper, updateFight } from '@/lib/arena/engine';
import ArenaStage from './ArenaStage';
import ArenaHud from './ArenaHud';
import ArenaControls from './ArenaControls';

// One fight: the loop that advances the engine, the canvas that draws it, and
// the moment the result is handed to the page.
export default function ArenaBattle({ boss, token, attackBonus = 0, demo = false, onFinish }) {
  const fightRef = useRef(null);
  if (!fightRef.current) fightRef.current = createFight({ boss, attackBonus });

  const [, force] = useState(0);
  const doneRef = useRef(false);
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let acc = 0;

    const loop = (now) => {
      const dt = Math.min(0.06, Math.max(0, (now - last) / 1000));
      last = now;
      updateFight(fightRef.current, dt);

      acc += dt;
      if (acc >= 0.1) {
        acc = 0;
        force((v) => v + 1);
      }

      if (fightRef.current.result && !doneRef.current) {
        doneRef.current = true;
        const summary = fightSummary(fightRef.current);
        window.setTimeout(() => finishRef.current?.(summary), 950);
      }
      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const f = fightRef.current;
  const over = !!f.result;

  return (
    <div className="space-y-2">
      {/* Both health bars, the super meter and the clock stay pinned under the
          page header, so they are readable whatever the fight does to the page. */}
      <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-20 rounded-xl border border-[#1B2620] bg-[#0B0F0D]/95 backdrop-blur shadow-[0_8px_20px_rgba(0,0,0,.55)]">
        <ArenaHud fight={f} token={token} />
      </div>

      <div className="rounded-2xl border border-[#1B2620] bg-[#0B0F0D] overflow-hidden">
        <div className="relative">
          <ArenaStage
            fightRef={fightRef}
            tokenLabel={token.symbol}
            tokenImage={token.image_url}
            bossColor={boss.color}
          />
          {over && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/50 animate-[sp-up_.3s_ease-out_both]">
              <span
                className="text-3xl font-black tracking-[.08em]"
                style={{
                  color: f.result === 'won' ? '#10B981' : '#ff4d6d',
                  textShadow: `0 0 24px ${f.result === 'won' ? 'rgba(16,185,129,.8)' : 'rgba(255,77,109,.8)'}`,
                }}
              >
                {f.result === 'won' ? 'K.O.!' : 'DOWN'}
              </span>
            </div>
          )}
        </div>

        <ArenaControls
          disabled={over}
          special={f.special}
          onAttack={() => playerAttack(f)}
          onParry={() => playerParry(f)}
          onSuper={() => playerSuper(f)}
        />

        <div className="px-3 pb-3 flex items-center justify-between text-[10px] font-bold uppercase tracking-[.12em] text-white/60">
          <span>{demo ? 'Free demo · not recorded' : 'Ranked · recorded on win'}</span>
          <span>+{Math.round(attackBonus * 100)}% attack</span>
        </div>
      </div>
    </div>
  );
}