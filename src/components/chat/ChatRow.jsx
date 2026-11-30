import { Link } from 'react-router-dom';
import Avatar from '@/components/Avatar';
import { displayName } from '@/lib/profiles';
import { timeAgo } from '@/lib/timeAgo';

// One message in the shared room: who wrote it, when, and the words.
export default function ChatRow({ message, profile, mine }) {
  return (
    <div className="flex gap-2.5">
      <Link to={`/profile/${message.wallet_address}`} aria-label="Open profile">
        <Avatar profile={profile} address={message.wallet_address} size={32} />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className={`truncate text-xs font-bold ${mine ? 'text-[#00ff88]' : 'text-white/80'}`}>
            {displayName(profile, message.wallet_address)}
          </span>
          <span className="flex-shrink-0 text-[10px] text-white/25">{timeAgo(message.created_date)}</span>
        </div>
        <p
          className={`mt-1 whitespace-pre-wrap break-words rounded-2xl rounded-tl-md px-3 py-2 text-sm leading-snug ${
            mine ? 'bg-[rgba(0,255,136,0.12)] text-white' : 'bg-[#141518] text-white/85'
          }`}
        >
          {message.body}
        </p>
      </div>
    </div>
  );
}