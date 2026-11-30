const TABS = [
  { key: 'about', label: 'About' },
  { key: 'pairs', label: 'Pairs' },
  { key: 'holders', label: 'Holders' },
  { key: 'callouts', label: 'Callouts' },
  { key: 'liquidity', label: 'Liquidity' },
];

// The selection menu that splits the token's information into readable views,
// so the page no longer stacks every card on top of each other.
export default function TokenTabs({ value, onChange }) {
  return (
    <div className="-mx-4 overflow-x-auto border-b border-white/5 px-2">
      <div className="flex min-w-max">
        {TABS.map((tab) => {
          const active = value === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => onChange(tab.key)}
              aria-current={active ? 'page' : undefined}
              className={`relative px-3 pb-2.5 pt-1 text-[13px] font-bold transition-colors duration-200 ${
                active ? 'text-white' : 'text-white/40 hover:text-white/70'
              }`}
            >
              {tab.label}
              {active && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-[#00ff88]" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}