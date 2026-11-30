import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Globe, Send, AtSign, User, Pencil, Copy } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import TokenInfoRows from './TokenInfoRows';
import EditLinksSheet from './EditLinksSheet';
import { tokenLinkList } from '@/lib/tokenLinks';
import { shortAddr } from '@/lib/profiles';

const LINK_ICON = { website: Globe, telegram: Send, x: AtSign };

const pill =
  'flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[.04] px-2.5 py-1.5 text-[11px] font-bold text-white/75 transition duration-200 hover:border-[#00ff88]/40 hover:text-[#00ff88]';

// Everything a visitor reads before trading: what the token is, where the project
// lives, and who launched it. The creator (or the platform admin) can publish the
// website and socials from here.
export default function AboutTab({ token, market, canEdit, onSaved }) {
  const { toast } = useToast();
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);

  const links = tokenLinkList(token);
  const description = token.description || 'A new memecoin on the Stellar network.';
  const long = description.length > 150;

  const copyContract = async () => {
    const value = `${token.asset_code || token.symbol}:${token.issuer || ''}`;
    try {
      await navigator.clipboard.writeText(value);
      toast({ title: 'Contract copied' });
    } catch {
      toast({ title: 'Could not copy the contract', variant: 'destructive' });
    }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-[#141518] p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white/80">Overview</h3>
          {canEdit && (
            <button
              onClick={() => setEditing(true)}
              className="flex items-center gap-1 text-[11px] font-bold text-[#00ff88]"
            >
              <Pencil size={11} /> Edit links
            </button>
          )}
        </div>

        <p
          className={`mt-2 overflow-hidden text-sm leading-relaxed text-white/60 ${
            !expanded && long ? 'max-h-[5.5rem]' : ''
          }`}
        >
          {description}
        </p>
        {long && (
          <button
            onClick={() => setExpanded((v) => !v)}
            className="mt-1 text-[11px] font-bold text-white/40 transition hover:text-white/70"
          >
            {expanded ? 'Show less' : 'Show more'}
          </button>
        )}

        <div className="mt-3 flex flex-wrap gap-1.5">
          {links.map((link) => {
            const Icon = LINK_ICON[link.key] || Globe;
            return (
              <a key={link.key} href={link.href} target="_blank" rel="noopener noreferrer nofollow" className={pill}>
                <Icon size={12} />
                {link.label}
                <span className="max-w-[88px] truncate font-normal text-white/35">{link.host}</span>
              </a>
            );
          })}

          {token.creator && (
            <Link to={`/profile/${token.creator}`} className={pill}>
              <User size={12} />
              Creator
              <span className="font-mono font-normal text-white/35">{shortAddr(token.creator)}</span>
            </Link>
          )}

          {token.issuer && (
            <button onClick={copyContract} className={pill}>
              <Copy size={12} />
              {token.asset_code || token.symbol}
            </button>
          )}
        </div>

        {!links.length && (
          <p className="mt-2 text-[11px] text-white/30">
            {canEdit
              ? 'Add a website and socials so traders can check the project.'
              : 'The creator has not added a website or socials yet.'}
          </p>
        )}
      </div>

      <TokenInfoRows token={token} market={market} />

      {canEdit && (
        <EditLinksSheet token={token} open={editing} onOpenChange={setEditing} onSaved={onSaved} />
      )}
    </div>
  );
}