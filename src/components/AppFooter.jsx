// The platform notice: it sits under every screen, so scrolling to the bottom of
// any section ends on the same disclaimer and copyright.
export default function AppFooter() {
  return (
    <footer className="mx-auto max-w-lg border-t border-white/5 px-6 pt-7 pb-[calc(5rem+env(safe-area-inset-bottom))] text-center">
      <p className="text-[10px] leading-relaxed text-[#F2F7F4]/40">
        <span className="font-extrabold text-[#F2F7F4]/60">Disclaimer:</span>{' '}
        Tokens created and listed on this platform are meme tokens made purely for entertainment and fun.
        Nothing here constitutes financial or investment advice.
      </p>
      <p className="mt-2 text-[10px] text-[#F2F7F4]/35">
        © Since 2026 Stellar Pump · All rights reserved.
      </p>
    </footer>
  );
}