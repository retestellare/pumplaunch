import { useEffect, useState } from 'react';
import { Image } from '@/components/ui/image';
import { cachedLogo, requestLogo } from '@/lib/tomlImage';

const COLORS = ['#ff6b6b', '#4ecdc4', '#ffe66d', '#a8e6cf', '#c7a8ff', '#ffaaa5', '#7fd8ff', '#ffb3d9', '#ffd166', '#06d6a0'];

// A token launched here carries its own logo; any other Stellar asset shows the
// image its issuer publishes in stellar.toml, fetched once through the backend
// and then shown everywhere. Until it arrives — or when the issuer publishes
// nothing — the ticker's initial stands in.
export default function TokenIcon({ token, size = 40, shape = 'circle' }) {
  const sym = token?.symbol || token?.code || token?.name || '?';
  const code = token?.asset_code || token?.code || token?.symbol || '';
  const issuer = token?.issuer || '';
  const stored = token?.image_url || '';
  const homeDomain = token?.home_domain || '';

  const [published, setPublished] = useState(() => (stored ? '' : cachedLogo(code, issuer)));
  // A published address can still answer with something that is not an image:
  // the letter then stays, rather than a broken picture.
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
    if (stored || !issuer) return;
    const known = cachedLogo(code, issuer);
    if (known) {
      setPublished(known);
      return;
    }
    let alive = true;
    setPublished('');
    requestLogo(code, issuer, homeDomain).then((url) => {
      if (alive && url) setPublished(url);
    });
    return () => {
      alive = false;
    };
  }, [stored, code, issuer, homeDomain]);

  const src = broken ? '' : stored || published;
  const radius = shape === 'square' ? 'rounded-xl' : 'rounded-full';

  if (src) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`${radius} overflow-hidden shrink-0 ring-1 ring-[#16211E]`}
      >
        <Image
          src={src}
          alt={sym}
          fittingType="fill"
          className="w-full h-full"
          onError={() => setBroken(true)}
        />
      </div>
    );
  }

  const color = COLORS[sym.charCodeAt(0) % COLORS.length] || COLORS[0];
  return (
    <div
      style={{ width: size, height: size, background: color, fontSize: size * 0.4 }}
      className={`${radius} flex items-center justify-center font-black text-black/80 shrink-0`}
    >
      {sym.charAt(0).toUpperCase()}
    </div>
  );
}