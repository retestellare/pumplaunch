import { useEffect, useRef } from 'react';

const W = 360;
const H = 232;
const FLOOR = H - 52;

// The arena is drawn, not composed: one canvas, one frame loop, reading the fight
// object the engine mutates. React only ever renders the bars around it.
export default function ArenaStage({ fightRef, tokenLabel, tokenImage, bossColor }) {
  const canvasRef = useRef(null);
  const imageRef = useRef(null);

  useEffect(() => {
    if (!tokenImage) {
      imageRef.current = null;
      return undefined;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imageRef.current = img;
    };
    img.onerror = () => {
      imageRef.current = null;
    };
    img.src = tokenImage;
    return () => {
      imageRef.current = null;
    };
  }, [tokenImage]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    let scale = 1;
    let raf = 0;

    const resize = () => {
      const cssWidth = canvas.clientWidth || W;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(cssWidth * dpr);
      canvas.height = Math.round(cssWidth * (H / W) * dpr);
      scale = canvas.width / W;
    };
    resize();
    window.addEventListener('resize', resize);

    const draw = () => {
      const f = fightRef.current;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const shake = f?.shake || 0;
      if (shake > 0) {
        ctx.translate((Math.random() - 0.5) * shake * 9, (Math.random() - 0.5) * shake * 7);
      }
      drawArena(ctx);
      if (f) {
        drawBoss(ctx, f, bossColor || '#ef4444');
        drawSlash(ctx, f);
        drawPlayer(ctx, f, tokenLabel, imageRef.current);
        drawFloats(ctx, f);
        drawOverlays(ctx, f);
      }
      raf = requestAnimationFrame(draw);
    };
    draw();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [fightRef, tokenLabel, bossColor]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="block w-full select-none"
      style={{ aspectRatio: `${W} / ${H}` }}
    />
  );
}

function drawArena(ctx) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0B0F0D');
  sky.addColorStop(0.55, '#0D1A14');
  sky.addColorStop(1, '#08120D');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W / 2, FLOOR - 26, 8, W / 2, FLOOR - 26, W * 0.62);
  glow.addColorStop(0, 'rgba(16,185,129,0.18)');
  glow.addColorStop(1, 'rgba(16,185,129,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(16,185,129,0.12)';
  ctx.lineWidth = 1;
  for (let x = -40; x <= W; x += 36) {
    ctx.beginPath();
    ctx.moveTo(x, FLOOR);
    ctx.lineTo(x + 70, H);
    ctx.stroke();
  }
  for (let i = 0; i < 5; i++) {
    const y = FLOOR + i * 13;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(16,185,129,0.35)';
  ctx.beginPath();
  ctx.moveTo(0, FLOOR);
  ctx.lineTo(W, FLOOR);
  ctx.stroke();
}

function drawBoss(ctx, f, color) {
  const telegraph = f.phase === 'windup';
  const strike = f.phase === 'strike' ? f.phaseLeft / 0.35 : 0;
  const x = 262 - strike * 34;
  const y = FLOOR - 48 + Math.sin(f.time * 2.2) * 4;
  const r = 54;

  if (telegraph) {
    ctx.save();
    ctx.strokeStyle = `rgba(239,68,68,${0.35 + 0.45 * Math.abs(Math.sin(f.time * 18))})`;
    ctx.lineWidth = 4;
    ctx.shadowColor = '#ef4444';
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.arc(x, y, r + 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = f.bossHit > 0 ? 34 : 16;
  const body = ctx.createRadialGradient(x - 16, y - 18, 6, x, y, r);
  body.addColorStop(0, '#1B2522');
  body.addColorStop(1, '#0B0F0D');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.restore();

  const eye = telegraph ? '#ff2d55' : '#F2F7F4';
  ctx.fillStyle = eye;
  ctx.beginPath();
  ctx.arc(x - 17, y - 12, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + 17, y - 12, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0B0F0D';
  ctx.beginPath();
  ctx.arc(x - 15, y - 11, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + 19, y - 11, 2.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x - 21, y + 21);
  ctx.lineTo(x - 10, y + 12);
  ctx.lineTo(x, y + 23);
  ctx.lineTo(x + 10, y + 12);
  ctx.lineTo(x + 21, y + 21);
  ctx.stroke();

  if (telegraph) {
    ctx.fillStyle = '#ff2d55';
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('!', x, y - r - 14);
  }
}

function drawPlayer(ctx, f, label, img) {
  const lunge = f.slash > 0 ? f.slash * 22 : 0;
  const x = 96 + lunge;
  const y = FLOOR - 34;
  const r = 34;

  if (f.parryLeft > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(96,165,250,0.9)';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#60a5fa';
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(x, y, r + 13 + Math.sin(f.time * 12) * 2, -1.25, 1.25);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.shadowColor = '#10B981';
  ctx.shadowBlur = 20;
  ctx.fillStyle = '#0E1411';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = f.playerHit > 0 ? '#ff4d6d' : '#10B981';
  ctx.stroke();
  ctx.restore();

  if (img) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r - 5, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, x - r + 5, y - r + 5, (r - 5) * 2, (r - 5) * 2);
    ctx.restore();
  } else {
    ctx.fillStyle = '#10B981';
    ctx.font = '900 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(label || '?').slice(0, 1).toUpperCase(), x, y + 1);
    ctx.textBaseline = 'alphabetic';
  }
}

function drawSlash(ctx, f) {
  if (f.slash <= 0) return;
  const p = 1 - f.slash;
  ctx.save();
  ctx.globalAlpha = f.slash;
  ctx.strokeStyle = '#10B981';
  ctx.lineWidth = 5;
  ctx.shadowColor = '#10B981';
  ctx.shadowBlur = 20;
  ctx.beginPath();
  ctx.arc(176, FLOOR - 44, 42 + p * 68, -0.95, 0.95);
  ctx.stroke();
  ctx.restore();
}

function drawFloats(ctx, f) {
  for (const fl of f.floats) {
    const alpha = Math.max(0, Math.min(1, fl.life / 0.9));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    if (fl.kind === 'crit') {
      ctx.fillStyle = '#FFB020';
      ctx.font = '900 22px system-ui, sans-serif';
    } else if (fl.kind === 'super') {
      ctx.fillStyle = '#10B981';
      ctx.font = '900 26px system-ui, sans-serif';
    } else if (fl.kind === 'player') {
      ctx.fillStyle = '#FF4D6D';
      ctx.font = '900 18px system-ui, sans-serif';
    } else if (fl.kind === 'guard') {
      ctx.fillStyle = '#60A5FA';
      ctx.font = '900 15px system-ui, sans-serif';
    } else {
      ctx.fillStyle = '#F2F7F4';
      ctx.font = '900 18px system-ui, sans-serif';
    }
    ctx.fillText(fl.text, fl.x * W, fl.y * H);
    ctx.restore();
  }
}

function drawOverlays(ctx, f) {
  if (f.flash > 0) {
    ctx.save();
    ctx.globalAlpha = f.flash * 0.18;
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
  if (f.superFx > 0) {
    ctx.save();
    ctx.globalAlpha = f.superFx * 0.4;
    ctx.fillStyle = '#10B981';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}