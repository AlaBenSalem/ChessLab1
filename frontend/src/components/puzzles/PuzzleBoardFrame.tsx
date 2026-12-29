import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { PuzzleModeState } from './PuzzleMode';
import { getFeedbackTone } from './feedback';
import { flashRing, playFx } from './fx';

/**
 * Square, rounded frame around your existing board. It sizes itself to the
 * largest square that fits (never overflows) and reacts to move results with a
 * shake on a wrong move and a green glow on a right one. The board inside is
 * untouched; render it as the child.
 */
export function PuzzleBoardFrame({ mode, children }: { mode: PuzzleModeState; children: ReactNode }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const lastMessage = useRef(mode.message);
  const tone = getFeedbackTone(mode);

  useEffect(() => {
    if (lastMessage.current === mode.message) return;
    lastMessage.current = mode.message;
    if (tone === 'error') {
      playFx(frameRef.current, 'shake');
      flashRing(ringRef.current, 'rgba(255,122,147,0.55)');
    } else if (tone === 'solved') {
      flashRing(ringRef.current, 'rgba(139,227,106,0.6)');
    } else if (tone === 'correct') {
      flashRing(ringRef.current, 'rgba(139,227,106,0.4)');
    }
  }, [mode.message, tone]);

  return (
    <div className="flex aspect-square w-full items-center justify-center [container-type:size] lg:aspect-auto lg:h-full">
      <div
        ref={frameRef}
        className="relative aspect-square w-[min(100cqw,100cqh)] overflow-hidden rounded-[18px] border border-[#873FFF]/30 bg-[#171629] shadow-[0_30px_80px_-30px_rgba(0,0,0,0.95),0_0_0_1px_rgba(0,0,0,0.4),0_0_60px_-20px_rgba(135,63,255,0.45)]"
      >
        <div className="h-full w-full">{children}</div>
        <div ref={ringRef} aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0" />
      </div>
    </div>
  );
}
