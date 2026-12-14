/** Monochrome SIM card icon used by the disguise layer. */
export function SimIcon({ size = 24, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M5.5 3.5h8.2L19 8.8V20.5h-13.5V3.5z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <rect x="8" y="12" width="8" height="6" rx="1" stroke="currentColor" strokeWidth="1.4" />
      <path d="M12 12v6M8 15h8" stroke="currentColor" strokeWidth="1.2" />
      <path d="M8.4 3.5v3.4M13.7 3.5v3.4M5.5 6.9h4.2" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

/** Faux Android status bar (clock + signal + battery) for immersion. */
export function FauxStatusBar({ dark = false }: { dark?: boolean }) {
  const color = dark ? 'text-white' : 'text-[#1a1a1a]';
  return (
    <div
      className={`flex h-6 shrink-0 items-center justify-between px-3 text-[11px] font-medium ${color} select-none`}
      style={{ background: dark ? '#000' : 'transparent' }}
    >
      <span className="tabular-nums" data-stk-clock>
        {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
      </span>
      <div className="flex items-center gap-1.5">
        {/* signal */}
        <svg width="14" height="12" viewBox="0 0 14 12" aria-hidden="true">
          <rect x="0" y="8" width="2.5" height="4" fill="currentColor" />
          <rect x="3.8" y="5.5" width="2.5" height="6.5" fill="currentColor" />
          <rect x="7.6" y="3" width="2.5" height="9" fill="currentColor" />
          <rect x="11.4" y="0.5" width="2.5" height="11.5" fill="currentColor" opacity="0.35" />
        </svg>
        {/* wifi */}
        <svg width="13" height="12" viewBox="0 0 16 12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M1.5 4.2a10 10 0 0 1 13 0" />
          <path d="M4 7a6.4 6.4 0 0 1 8 0" />
          <circle cx="8" cy="9.8" r="1.1" fill="currentColor" stroke="none" />
        </svg>
        {/* battery */}
        <svg width="18" height="11" viewBox="0 0 20 11" aria-hidden="true">
          <rect x="0.5" y="1" width="16" height="9" rx="2" stroke="currentColor" fill="none" strokeWidth="1.2" />
          <rect x="2" y="2.5" width="10" height="6" rx="1" fill="currentColor" />
          <rect x="17.5" y="3.5" width="2" height="4" rx="1" fill="currentColor" />
        </svg>
      </div>
    </div>
  );
}
