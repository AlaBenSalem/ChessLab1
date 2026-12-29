import { useRef } from 'react';
import { FastForward, Rewind } from 'lucide-react';
import type { PuzzleModeState } from './PuzzleMode';
import { haptic } from '../../lib/haptic';
import { KnightArt, PieceRow } from './art';
import { playFx } from './fx';
import { cx } from './ui';

interface Props {
  /** Optional. When given, the panel also tells the player whose turn it is. */
  mode?: Pick<PuzzleModeState, 'displayPosition' | 'puzzle' | 'loading' | 'reviewStep' | 'moveCount' | 'canReviewPrevious' | 'canReviewNext' | 'previousMove' | 'nextMove'>;
  className?: string;
}

export function PuzzleIntroPanel({ mode, className }: Props) {
  const knightRef = useRef<HTMLSpanElement>(null);
  const turn = mode?.puzzle && !mode.loading ? mode.displayPosition.turn() : null;

  const hop = () => {
    haptic('drop');
    playFx(knightRef.current, 'hop');
  };

  return (
    <section
      aria-label="About this puzzle"
      className={cx(
        'cl-font relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[22px] border border-[#873FFF]/25',
        'bg-[linear-gradient(165deg,#1C1935_0%,#141226_55%,#100F1F_100%)]',
        'shadow-[0_28px_70px_-34px_rgba(0,0,0,0.95),inset_0_1px_0_rgba(196,181,253,0.07)]',
        className,
      )}
    >
      {/* ambient light */}
      <div aria-hidden="true" className="pointer-events-none absolute -top-24 left-1/2 h-[360px] w-[360px] -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(135,63,255,0.34),transparent)]" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 left-1/2 h-[320px] w-[420px] -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(168,85,247,0.2),transparent)]" />

      <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 pb-[clamp(72px,14vh,128px)] pt-8 text-center">
        <button
          type="button"
          onClick={hop}
          aria-label="Knight mascot. Activate to make it jump."
          className="cl-focus rounded-2xl p-1 transition-transform duration-150 active:scale-95 motion-reduce:active:scale-100 [-webkit-tap-highlight-color:transparent]"
        >
          <span ref={knightRef} className="block">
            <KnightArt className="h-[clamp(108px,22vh,196px)] w-auto drop-shadow-[0_0_28px_rgba(135,63,255,0.65)]" />
          </span>
        </button>

        <h1 className="mt-5 text-[26px] font-bold leading-tight text-[#F5F3FF]">Chess Puzzle</h1>
        <p className="mt-1.5 text-[15px] text-[#C4B5FD]">Find the best move!</p>

        <div aria-hidden="true" className="mt-4 flex items-center gap-2">
          <span className="h-px w-10 bg-[linear-gradient(90deg,transparent,#A855F7)]" />
          <span className="h-1.5 w-1.5 rotate-45 bg-[#A855F7]" />
          <span className="h-px w-10 bg-[linear-gradient(270deg,transparent,#A855F7)]" />
        </div>

        <div role="group" aria-label="Puzzle move navigation. Use the left and right arrow keys to review moves." className="mt-6 flex w-full items-center justify-between gap-3 rounded-2xl border border-[#873FFF]/25 bg-[#211F3B]/60 p-3.5 backdrop-blur-sm">
          <button
            type="button"
            aria-label="Previous puzzle move"
            title="Previous move (left arrow)"
            disabled={!mode?.canReviewPrevious}
            onClick={mode?.previousMove}
            className="cl-focus flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#F5F3FF] transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <Rewind size={23} aria-hidden="true" />
          </button>
          <span className="min-w-0 flex-1 text-center text-sm font-medium text-[#C4B5FD]" aria-live="polite">
            {mode?.loading ? 'Loading moves…' : `Move ${mode?.reviewStep ?? 0} of ${mode?.moveCount ?? 0}`}
          </span>
          <button
            type="button"
            aria-label="Next puzzle move"
            title="Next move (right arrow)"
            disabled={!mode?.canReviewNext}
            onClick={mode?.nextMove}
            className="cl-focus flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#F5F3FF] transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <FastForward size={23} aria-hidden="true" />
          </button>
        </div>

        {turn && (
          <p className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#873FFF]/30 bg-[#873FFF]/12 px-3.5 py-1.5 text-[13px] font-medium text-[#F5F3FF]">
            <span className={cx('h-3 w-3 rounded-full border border-[#873FFF]', turn === 'w' ? 'bg-[#F5F3FF]' : 'bg-[#0D0C18]')} aria-hidden="true" />
            {turn === 'w' ? 'White' : 'Black'} to move
          </p>
        )}
      </div>

      <PieceRow className="pointer-events-none absolute inset-x-0 bottom-0 z-0 mx-auto h-auto w-[88%] max-w-[360px] text-[#873FFF]/20 [mask-image:linear-gradient(to_top,black_35%,transparent)]" />
    </section>
  );
}
