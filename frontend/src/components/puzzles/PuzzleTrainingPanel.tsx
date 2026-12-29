import { useEffect, useId, useRef, useState } from 'react';
import type { PuzzleModeState } from './PuzzleMode';
import { ConfettiBurst } from './Confetti';
import { difficultyLabel, getFeedbackTone } from './feedback';
import { PuzzleActionButtons } from './PuzzleActionButtons';
import { PuzzleDifficultySelector } from './PuzzleDifficultySelector';
import { PuzzleFeedback } from './PuzzleFeedback';
import { PuzzleHeader } from './PuzzleHeader';
import { PuzzleRatingCard } from './PuzzleRatingCard';
import { PuzzleStats } from './PuzzleStats';
import { RecentAttempts } from './RecentAttempts';
import { PANEL, cx } from './ui';
import { usePuzzleFx } from './usePuzzleFx';

/** Right-hand training panel. Every control is wired to the existing puzzle mode state. */
export function PuzzleTrainingPanel({ mode }: { mode: PuzzleModeState }) {
  const [statsOpen, setStatsOpen] = useState(false);
  const [nextAttention, setNextAttention] = useState(0);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const statsId = useId();
  const celebrations = usePuzzleFx(mode);

  // The difficulty filter only applies when the next puzzle loads, so say so.
  const puzzleId = mode.puzzle?.puzzleId;
  const latestDifficulty = useRef(mode.difficulty);
  const [loadedDifficulty, setLoadedDifficulty] = useState(mode.difficulty);
  useEffect(() => { latestDifficulty.current = mode.difficulty; }, [mode.difficulty]);
  useEffect(() => { if (puzzleId) setLoadedDifficulty(latestDifficulty.current); }, [puzzleId]);
  const difficultyNote = mode.difficulty !== loadedDifficulty
    ? `Applies from your next puzzle.`
    : null;

  useEffect(() => {
    if (!statsOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setStatsOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [statsOpen]);

  const tone = getFeedbackTone(mode);

  return (
    <section
      aria-label="Puzzle training"
      className={cx(PANEL, 'cl-font relative flex h-full min-h-0 flex-1 flex-col overflow-hidden text-[#F5F3FF]')}
    >
      <PuzzleHeader
        title={mode.dailyMode ? 'Daily puzzle' : 'Puzzle training'}
        statsOpen={statsOpen}
        statsControlsId={statsId}
        onToggleStats={() => setStatsOpen(open => !open)}
        onExit={mode.exit}
      />

      <div className="relative min-h-0 flex-1">
        <div className="cl-scroll flex h-full flex-col gap-5 overflow-y-auto px-5 py-5 [mask-image:linear-gradient(to_bottom,black_calc(100%-20px),transparent)]">
          <PuzzleDifficultySelector
            value={mode.difficulty}
            note={difficultyNote}
            onChange={value => {
              mode.setDifficulty(value);
              setNextAttention(count => count + 1);
            }}
          />
          <PuzzleRatingCard
            rating={mode.puzzle?.rating ?? null}
            loading={mode.loading}
            themes={mode.puzzle?.themes ?? []}
            difficultyLabel={loadedDifficulty === 'all' ? null : difficultyLabel(loadedDifficulty)}
            playerRating={mode.progress?.puzzleRating ?? null}
          />
          <PuzzleFeedback
            tone={tone}
            message={mode.loading ? 'Loading...' : mode.message}
            hint={mode.hint}
            cardRef={feedbackRef}
          />
          <PuzzleActionButtons
            loading={mode.loading}
            pending={mode.pending}
            previousCount={mode.previousCount}
            dailyMode={mode.dailyMode}
            nextAttentionKey={nextAttention}
            onHint={() => void mode.requestHint()}
            onReset={mode.reset}
            onNext={mode.next}
            onDaily={mode.daily}
            onPrevious={mode.previous}
          />
          <RecentAttempts attempts={mode.history} />
        </div>
        {statsOpen && <PuzzleStats id={statsId} progress={mode.progress} error={mode.progressError} />}
      </div>

      <ConfettiBurst fireKey={celebrations} originRef={feedbackRef} />
    </section>
  );
}
