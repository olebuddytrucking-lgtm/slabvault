/** Vault-door mark (drawn, not a third-party logo). Circular door, ticks, and a lever handle. */
export function VaultDial({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" focusable="false">
      <circle cx="16" cy="16" r="14.4" fill="#12161D" stroke="#F2B544" strokeWidth="1.5" />
      <circle cx="16" cy="16" r="12.6" fill="#1C222C" stroke="#C48E30" strokeWidth="0.6" />
      {[15, 45, 75, 105, 135, 165, 195, 225, 255, 285, 315, 345].map((a) => {
        const r = (Math.PI * a) / 180;
        const x = 16 + 13.5 * Math.cos(r);
        const y = 16 + 13.5 * Math.sin(r);
        return <circle key={a} cx={x} cy={y} r="0.7" fill="#F2B544" />;
      })}
      <circle cx="16" cy="16" r="8.6" fill="none" stroke="#F2B544" strokeWidth="1.4" />
      {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((a) => (
        <line
          key={a}
          x1="16"
          y1="7.2"
          x2="16"
          y2={a % 90 === 0 ? "5.4" : "6.2"}
          stroke="#F2B544"
          strokeWidth={a % 90 === 0 ? 1.6 : 1.2}
          strokeLinecap="round"
          transform={`rotate(${a} 16 16)`}
        />
      ))}
      <circle cx="16" cy="16" r="2.8" fill="#12161D" stroke="#F2B544" strokeWidth="1.2" />
      <circle cx="16" cy="16" r="1.1" fill="#F2B544" />
      {/* Lever at -40deg with a perpendicular grip */}
      <line x1="16" y1="16" x2="22.1" y2="10.9" stroke="#F2B544" strokeWidth="1.7" strokeLinecap="round" />
      <line x1="19.4" y1="8.2" x2="24.8" y2="13.6" stroke="#F2B544" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="22.1" cy="10.9" r="0.8" fill="#F2B544" />
    </svg>
  );
}
