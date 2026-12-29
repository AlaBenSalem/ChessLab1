import { useEffect, useState } from 'react';
import type { CSSProperties, RefObject } from 'react';
import { areEffectsEnabled } from '../../lib/haptic';
import { prefersReducedMotion } from './fx';

interface Piece { id: number; dx: number; dy: number; rot: number; delay: number; w: number; h: number; color: string; round: boolean }
interface Burst { x: number; y: number; pieces: Piece[] }

const COLORS = ['#873FFF', '#A855F7', '#C4B5FD', '#8BE36A', '#FFC247', '#F5F3FF'];

function makePieces(count: number): Piece[] {
  return Array.from({ length: count }, (_, id) => {
    const angle = (-150 + Math.random() * 120) * (Math.PI / 180); // fan upward
    const distance = 90 + Math.random() * 170;
    const size = 6 + Math.random() * 5;
    return {
      id,
      dx: Math.cos(angle) * distance,
      dy: Math.sin(angle) * distance,
      rot: (Math.random() - 0.5) * 1080,
      delay: Math.random() * 90,
      w: size,
      h: Math.random() > 0.5 ? size : size * 0.45,
      color: COLORS[id % COLORS.length] ?? '#A855F7',
      round: Math.random() > 0.7,
    };
  });
}

/** Bursts from the centre of originRef each time fireKey increases. */
export function ConfettiBurst({ fireKey, originRef }: { fireKey: number; originRef: RefObject<HTMLElement | null> }) {
  const [burst, setBurst] = useState<Burst | null>(null);

  useEffect(() => {
    if (fireKey === 0 || !areEffectsEnabled() || prefersReducedMotion()) return;
    const rect = originRef.current?.getBoundingClientRect();
    setBurst({
      x: rect ? rect.left + rect.width / 2 : window.innerWidth / 2,
      y: rect ? rect.top + rect.height / 2 : window.innerHeight / 2,
      pieces: makePieces(30),
    });
    const timer = window.setTimeout(() => setBurst(null), 1700);
    return () => window.clearTimeout(timer);
  }, [fireKey, originRef]);

  if (!burst) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[80]">
      {burst.pieces.map(piece => (
        <span
          key={piece.id}
          className="cl-confetti"
          style={{
            left: burst.x,
            top: burst.y,
            width: piece.w,
            height: piece.h,
            background: piece.color,
            borderRadius: piece.round ? 9999 : 2,
            animationDelay: `${piece.delay}ms`,
            '--dx': `${piece.dx}px`,
            '--dy': `${piece.dy}px`,
            '--rot': `${piece.rot}deg`,
          } as CSSProperties}
        />
      ))}
    </div>
  );
}
