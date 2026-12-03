import { base44 } from '@/api/base44Client';
import { weekKey } from './week';

// This week's two rankings: the fighters who have beaten the most bosses, and
// the tokens that have carried them there.
export async function loadArenaLeaderboard() {
  const week = weekKey();
  const [fighters, tokens] = await Promise.all([
    base44.entities.ArenaLeaderboard.filter({ kind: 'fighter', week_key: week }, '-bosses_defeated', 10).catch(() => []),
    base44.entities.ArenaLeaderboard.filter({ kind: 'token', week_key: week }, '-bosses_defeated', 10).catch(() => []),
  ]);
  return {
    week,
    fighters: (Array.isArray(fighters) ? fighters : fighters?.items || []).filter((f) => (f.bosses_defeated || 0) > 0),
    tokens: (Array.isArray(tokens) ? tokens : tokens?.items || []).filter((t) => (t.bosses_defeated || 0) > 0),
  };
}