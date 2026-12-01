/** Vault-door mark from the official Option C small-size variant (48px and below): no inner circle, thicker door outline, 50% thicker spokes than the first small cut, solid center hub with no hole, knobs on the spoke ends. */
export function VaultDial({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="80 89 345 334" className={className} aria-hidden="true" focusable="false">
      <rect x="96" y="170" width="30" height="50" rx="9" fill="#F2B544" />
      <rect x="96" y="296" width="30" height="50" rx="9" fill="#F2B544" />
      <rect x="120" y="118" width="276" height="276" rx="46" fill="none" stroke="#F2B544" strokeWidth="31.2" />
      <g stroke="#F2B544" strokeWidth="32.400000000000006" strokeLinecap="round">
        <line x1="258" y1="256" x2="258" y2="192" />
        <line x1="258" y1="256" x2="313" y2="288" />
        <line x1="258" y1="256" x2="203" y2="288" />
      </g>
      <circle cx="258" cy="192" r="22.5" fill="#F2B544" />
      <circle cx="313" cy="288" r="22.5" fill="#F2B544" />
      <circle cx="203" cy="288" r="22.5" fill="#F2B544" />
      <circle cx="258" cy="256" r="28" fill="#F2B544" />
    </svg>
  );
}
