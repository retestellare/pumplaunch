import { Droplets, Waves, GraduationCap, Users, Flame, Lock, BadgeCheck, Layers } from 'lucide-react';

export const BADGE_ICONS = {
  droplets: Droplets,
  waves: Waves,
  cap: GraduationCap,
  users: Users,
  flame: Flame,
  lock: Lock,
  badge: BadgeCheck,
  layers: Layers,
};

// The badges a token has earned, as compact chips beside its name.
export default function BadgeChips({ badges = [], onlyEarned = true, className = '' }) {
  const list = badges.filter((b) => (onlyEarned ? b.earned : true));
  if (!list.length) return null;

  return (
    <div className={`flex flex-wrap gap-1.5 ${className}`}>
      {list.map((badge) => {
        const Icon = BADGE_ICONS[badge.icon] || BadgeCheck;
        const on = !!badge.earned;
        return (
          <span
            key={badge.key}
            title={badge.hint}
            className={`flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-black uppercase tracking-[.06em] ${
              on ? 'border-white/10 bg-white/[.06] text-white/80' : 'border-white/5 text-white/20'
            }`}
          >
            <Icon size={11} style={on ? { color: badge.tone } : undefined} />
            {badge.label}
          </span>
        );
      })}
    </div>
  );
}