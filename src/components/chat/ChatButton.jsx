import { Link } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';

// The way into the shared room, sitting in the social header.
export default function ChatButton() {
  return (
    <Link
      to="/chat"
      aria-label="we3chat"
      className="flex items-center gap-1.5 rounded-full border border-[#00ff88]/30 bg-[#00ff88]/10 px-2.5 py-1 text-[11px] font-bold text-[#00ff88] transition duration-200 active:scale-95"
    >
      <MessageCircle size={13} />
      we3chat
    </Link>
  );
}