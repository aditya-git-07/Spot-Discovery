import { useMemo } from 'react';

interface NightScoutOverlayProps {
  active: boolean;
}

/**
 * Subtle electric-lime edge pulse and faint topographic scanline overlay
 * shown for 6 seconds when Night Scout Mode is toggled.
 */
export function NightScoutOverlay({ active }: NightScoutOverlayProps) {
  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[60] overflow-hidden night-scout-border"
    >
      <div className="night-scout-topo absolute inset-0" />
      <div className="night-scout-scanline absolute inset-x-0 h-28" />
    </div>
  );
}

interface KonamiBurstOverlayProps {
  active: boolean;
}

/**
 * Lightweight pure-CSS radar sweep + minimal lime/coral confetti burst
 * triggered when the Konami code is entered.
 */
export function KonamiBurstOverlay({ active }: KonamiBurstOverlayProps) {
  const pieces = useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => {
        const angle = (i / 28) * Math.PI * 2;
        const radius = 140 + ((i * 53) % 190);
        const dx = Math.round(Math.cos(angle) * radius);
        const dy = Math.round(Math.sin(angle) * radius - 35);
        const rot = ((i * 97) % 360) - 180;
        const color = i % 3 === 0 ? '#FF5E3A' : i % 3 === 1 ? '#B8FF2C' : '#F3F5F7';
        const delay = (i % 6) * 45;
        return { id: i, dx, dy, rot, color, delay };
      }),
    [],
  );

  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[65] flex items-center justify-center overflow-hidden"
    >
      <div className="konami-radar-ring h-48 w-48 rounded-full border-2 border-[#B8FF2C]/75" />
      <div
        className="konami-radar-ring absolute h-48 w-48 rounded-full border border-[#FF5E3A]/70"
        style={{ animationDelay: '180ms' }}
      />
      {pieces.map((piece) => (
        <span
          key={piece.id}
          className="konami-confetti-piece absolute h-2 w-2 rounded-[2px]"
          style={
            {
              backgroundColor: piece.color,
              '--dx': `${piece.dx}px`,
              '--dy': `${piece.dy}px`,
              '--rot': `${piece.rot}deg`,
              animationDelay: `${piece.delay}ms`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
