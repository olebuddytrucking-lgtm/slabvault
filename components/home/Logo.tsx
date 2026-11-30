/** Vault-dial mark (drawn, not a third-party logo). */
export function VaultDial({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" focusable="false">
      <rect x="1.5" y="1.5" width="29" height="29" rx="8" fill="#161B22" stroke="#F2B544" strokeWidth="1.5" />
      <circle cx="16" cy="16" r="8.5" fill="none" stroke="#F2B544" strokeWidth="1.8" />
      <circle cx="16" cy="16" r="2.4" fill="#F2B544" />
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <line key={a} x1="16" y1="5.8" x2="16" y2="8" stroke="#F2B544" strokeWidth="1.6" strokeLinecap="round" transform={`rotate(${a} 16 16)`} />
      ))}
      <line x1="16" y1="16" x2="21" y2="12" stroke="#F2B544" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
