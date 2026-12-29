import { Trophy } from 'lucide-react';
import { humanizeTheme } from './feedback';
import { useCountUp } from './useCountUp';
import { CARD, cx } from './ui';

interface Props {
  /** Rating of the puzzle on screen. null when there is no puzzle. */
  rating: number | null;
  loading: boolean;
  themes: string[];
  /** Only pass a level the current puzzle was actually loaded with. */
  difficultyLabel?: string | null;
  /** The player's own puzzle rating, when known. */
  playerRating?: number | null;
}

const CHIP = 'rounded-full border px-2.5 py-0.5 text-xs';

export function PuzzleRatingCard({ rating, loading, themes, difficultyLabel, playerRating }: Props) {
  const shown = useCountUp(rating);
  if (rating === null && !loading) return null;
  const visibleThemes = themes.slice(0, 3);
  const extra = themes.length - visibleThemes.length;

  return (
    <div className={cx(CARD, 'flex items-start gap-3 p-4')} aria-busy={loading}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFC247]/12 text-[#FFC247]">
        <Trophy size={20} aria-hidden="true" />
      </span>

      {loading || rating === null ? (
        <div className="flex-1 space-y-2.5 pt-1" aria-hidden="true">
          <div className="cl-shimmer h-4 w-28 rounded-md" />
          <div className="cl-shimmer h-3 w-40 rounded-md" />
        </div>
      ) : (
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-base font-semibold text-[#F5F3FF]">Rating: {shown}</p>
            {playerRating != null && (
              <p className="shrink-0 text-xs text-[#A7A1C4]">You: <span className="font-semibold text-[#C4B5FD]">{playerRating}</span></p>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {difficultyLabel && (
              <span className={cx(CHIP, 'border-[#873FFF]/40 bg-[#873FFF]/15 text-[#C4B5FD]')}>{difficultyLabel}</span>
            )}
            {visibleThemes.map(theme => (
              <span key={theme} className={cx(CHIP, 'border-white/10 bg-white/5 text-[#A7A1C4]')}>{humanizeTheme(theme)}</span>
            ))}
            {extra > 0 && <span className={cx(CHIP, 'border-white/10 bg-white/5 text-[#A7A1C4]')}>+{extra}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
