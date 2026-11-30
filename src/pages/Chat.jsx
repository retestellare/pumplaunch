import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, Loader2 } from 'lucide-react';
import useGoBack from '@/hooks/useGoBack';
import { base44 } from '@/api/base44Client';
import { useWallet } from '@/lib/wallet';
import { resolveProfiles } from '@/lib/profiles';
import ChatRow from '@/components/chat/ChatRow';
import ChatComposer from '@/components/chat/ChatComposer';
import { useToast } from '@/components/ui/use-toast';

const PAGE = 50;
const MAX_BODY = 500;

// One room for every wallet: history is kept in order and stays readable to all.
export default function Chat() {
  const goBack = useGoBack('/social');
  const { wallet, connect } = useWallet();
  const { toast } = useToast();
  const [messages, setMessages] = useState([]);
  const [profiles, setProfiles] = useState({});
  const [cursor, setCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);
  const skipScroll = useRef(false);
  const known = useRef(new Set());

  const loadProfiles = useCallback(async (addresses) => {
    const missing = [...new Set(addresses.filter(Boolean))].filter((a) => !known.current.has(a));
    if (!missing.length) return;
    missing.forEach((a) => known.current.add(a));
    const map = await resolveProfiles(missing);
    setProfiles((prev) => ({ ...prev, ...map }));
  }, []);

  useEffect(() => {
    let active = true;
    base44.entities.ChatMessage.filter({}, { sort: '-created_date', limit: PAGE })
      .then((page) => {
        if (!active) return;
        const items = [...(page.items || [])].reverse();
        setMessages(items);
        setCursor(page.next_cursor || null);
        loadProfiles(items.map((m) => m.wallet_address));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadProfiles]);

  // The room fills live as other people write.
  useEffect(() => {
    const unsubscribe = base44.entities.ChatMessage.subscribe((event) => {
      if (event.type !== 'create' || !event.data) return;
      setMessages((prev) => (prev.some((m) => m.id === event.data.id) ? prev : [...prev, event.data]));
      loadProfiles([event.data.wallet_address]);
    });
    return unsubscribe;
  }, [loadProfiles]);

  useEffect(() => {
    if (skipScroll.current) {
      skipScroll.current = false;
      return;
    }
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  const loadOlder = async () => {
    if (!cursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await base44.entities.ChatMessage.filter({}, { sort: '-created_date', limit: PAGE, cursor });
      const older = [...(page.items || [])].reverse();
      skipScroll.current = true;
      setMessages((prev) => [...older, ...prev]);
      setCursor(page.next_cursor || null);
      loadProfiles(older.map((m) => m.wallet_address));
    } finally {
      setLoadingOlder(false);
    }
  };

  const send = async (e) => {
    e.preventDefault();
    if (!wallet?.address) {
      connect();
      return;
    }
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const created = await base44.entities.ChatMessage.create({
        wallet_address: wallet.address,
        body: body.slice(0, MAX_BODY),
      });
      setDraft('');
      setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
      loadProfiles([wallet.address]);
    } catch {
      toast({ title: 'Message not sent', description: 'Please try again.', variant: 'destructive' });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0b0d] text-white max-w-lg mx-auto pb-[calc(9rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-30 bg-[#0a0b0d]/95 backdrop-blur border-b border-white/5 pt-[env(safe-area-inset-top)]">
        <div className="flex items-center gap-2.5 px-4 h-14">
          <button onClick={goBack} aria-label="Back" className="text-white/70">
            <ChevronLeft size={22} />
          </button>
          <div className="min-w-0">
            <h1 className="text-base font-bold leading-tight">we3chat</h1>
            <p className="text-[10px] text-white/35">One room for every wallet</p>
          </div>
        </div>
      </header>

      <main className="space-y-4 px-4 py-4">
        {cursor && (
          <button
            onClick={loadOlder}
            disabled={loadingOlder}
            className="mx-auto flex items-center gap-2 rounded-full border border-white/10 px-3 py-1.5 text-[11px] text-white/50 transition duration-200 disabled:opacity-50"
          >
            {loadingOlder && <Loader2 size={12} className="animate-spin" />}
            Load older messages
          </button>
        )}

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 size={22} className="animate-spin text-[#00ff88]" />
          </div>
        ) : messages.length === 0 ? (
          <p className="py-20 text-center text-sm text-white/35">The room is empty. Say the first word.</p>
        ) : (
          messages.map((m) => (
            <ChatRow
              key={m.id}
              message={m}
              profile={profiles[m.wallet_address]}
              mine={m.wallet_address === wallet?.address}
            />
          ))
        )}
        <div ref={bottomRef} />
      </main>

      <ChatComposer
        value={draft}
        onChange={setDraft}
        onSubmit={send}
        sending={sending}
        connected={!!wallet?.address}
        maxLength={MAX_BODY}
      />
    </div>
  );
}