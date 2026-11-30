import { Loader2, Send } from 'lucide-react';

export default function ChatComposer({ value, onChange, onSubmit, sending, connected, maxLength }) {
  return (
    <form
      onSubmit={onSubmit}
      className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-0 right-0 z-30 mx-auto flex max-w-lg items-center gap-2 border-t border-white/5 bg-[#0a0b0d]/95 px-3 py-2.5 backdrop-blur"
    >
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={connected ? 'Message everyone' : 'Connect a wallet to chat'}
        maxLength={maxLength}
        className="h-10 flex-1 rounded-xl bg-[#141518] px-3 text-sm text-white placeholder:text-white/30 focus:outline-none focus:ring-1 focus:ring-[#00ff88]/40"
      />
      <button
        type="submit"
        disabled={sending || !value.trim()}
        aria-label="Send"
        className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#00ff88] text-black transition duration-200 disabled:opacity-40"
      >
        {sending ? <Loader2 size={17} className="animate-spin" /> : <Send size={17} />}
      </button>
    </form>
  );
}