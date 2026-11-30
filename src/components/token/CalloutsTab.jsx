import { useCallback, useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Heart, MessageCircle, Plus, Loader2 } from 'lucide-react';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import Avatar from '@/components/Avatar';
import { Image } from '@/components/ui/image';
import CreatePost from '@/components/CreatePost';
import { resolveProfiles, displayName } from '@/lib/profiles';

function timeAgo(iso) {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

// What the community is saying about this token: the callouts traders posted
// with its symbol attached, newest first.
export default function CalloutsTab({ token }) {
  const [posts, setPosts] = useState([]);
  const [profiles, setProfiles] = useState({});
  const [loading, setLoading] = useState(true);
  const [composing, setComposing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const list = await base44.entities.Post.filter(
      { token_symbol: token.symbol },
      '-created_date',
      20
    ).catch(() => []);
    setPosts(list || []);
    const map = await resolveProfiles((list || []).map((p) => p.author));
    setProfiles(map);
    setLoading(false);
  }, [token.symbol]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-3">
      <button
        onClick={() => setComposing(true)}
        className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-white/15 py-3 text-[12px] font-bold text-white/60 transition hover:border-[#00ff88]/50 hover:text-[#00ff88]"
      >
        <Plus size={14} /> Add your callout
      </button>

      {loading ? (
        <div className="flex justify-center rounded-2xl bg-[#141518] py-16">
          <Loader2 size={22} className="animate-spin text-[#00ff88]" />
        </div>
      ) : posts.length === 0 ? (
        <div className="rounded-2xl bg-[#141518] p-6 text-center">
          <p className="text-sm font-bold text-white/70">No callouts yet</p>
          <p className="mt-1 text-xs text-white/35">
            Be the first to post about ${token.symbol} — every callout tagged with it shows up here.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {posts.map((post) => {
            const profile = profiles[post.author];
            return (
              <div key={post.id} className="rounded-2xl bg-[#141518] p-3.5">
                <div className="flex items-center gap-2">
                  <Avatar profile={profile} address={post.author} size={28} />
                  <span className="truncate text-xs font-bold text-white/85">
                    {displayName(profile, post.author)}
                  </span>
                  <span className="ml-auto shrink-0 text-[10px] text-white/25">
                    {timeAgo(post.created_date)}
                  </span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-white/70">{post.content}</p>
                {post.image_url && (
                  <div className="mt-2 h-48 w-full overflow-hidden rounded-xl">
                    <Image src={post.image_url} alt="" className="h-full w-full object-cover" />
                  </div>
                )}
                <div className="mt-2 flex items-center gap-3 text-[10px] text-white/30">
                  <span className="flex items-center gap-1">
                    <Heart size={11} /> {post.likes || 0}
                  </span>
                  <span className="flex items-center gap-1">
                    <MessageCircle size={11} /> {post.comments_count || 0}
                  </span>
                  {post.pnl ? (
                    <span className={post.pnl >= 0 ? 'text-[#00ff88]' : 'text-[#ff3b5c]'}>
                      {post.pnl >= 0 ? '+' : ''}
                      {Number(post.pnl).toFixed(2)}% PnL
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Sheet open={composing} onOpenChange={setComposing}>
        <SheetContent
          side="bottom"
          className="max-h-[88vh] gap-0 overflow-y-auto overscroll-contain rounded-t-2xl border-white/10 bg-[#0f1013] p-0 text-white"
        >
          <SheetTitle className="sr-only">New callout</SheetTitle>
          <CreatePost
            defaultTokenSymbol={token.symbol}
            onDone={() => {
              setComposing(false);
              load();
            }}
          />
        </SheetContent>
      </Sheet>
    </div>
  );
}