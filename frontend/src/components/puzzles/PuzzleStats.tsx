import { Vibrate } from 'lucide-react';
import type { PuzzleProgress } from '../../lib/puzzlesApi';
import { haptic, setEffectsEnabled, useEffectsEnabled } from '../../lib/haptic';
import { humanizeTheme } from './feedback';
import { cx, SECTION_TITLE } from './ui';

function EffectsSwitch() {
  const on = useEffectsEnabled();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => {
        setEffectsEnabled(!on);
        if (!on) haptic('tap'); // confirm with a buzz when turning on
      }}
      className="cl-focus flex w-full items-center gap-3 rounded-2xl border border-[#873FFF]/20 bg-[#211F3B]/60 p-3.5 text-left transition-colors hover:border-[#A855F7]/50"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#873FFF]/20 text-[#C4B5FD]">
        <Vibrate size={17} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-[#F5F3FF]">Haptics and effects</span>
        <span className="block text-xs text-[#A7A1C4]">Vibration, click ripples and confetti</span>
      </span>
      <span aria-hidden="true" className={cx('relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200', on ? 'bg-[#873FFF]' : 'bg-white/15')}>
        <span className={cx('absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200', on && 'translate-x-5')} />
      </span>
    </button>
  );
}

export function PuzzleStats({ id, progress, error }: { id: string; progress: PuzzleProgress | null; error?: string | null }) {
  const stats: [string, string | number][] = progress ? [
    ['Rating', progress.puzzleRating],
    ['Solved', progress.puzzlesSolved],
    ['Attempted', progress.puzzlesAttempted],
    ['Failed', progress.puzzlesFailed],
    ['Success', `${Math.round(progress.accuracy * 100)}%`],
    ['Avg. time', `${Math.round(progress.averageSolveTimeSeconds)}s`],
    ['Hints', progress.hintsUsed],
    ['Daily solved', progress.dailyPuzzlesCompleted],
    ['Streak', progress.currentStreak],
    ['Best streak', progress.bestStreak],
  ] : [];
  const ratingHistory = progress?.ratingHistory?.slice(0, 4) ?? [];
  const themeStats = progress?.themeStats?.slice(0, 4) ?? [];

  return (
    <div id={id} className="cl-sheet-in absolute inset-0 z-20 flex flex-col bg-[#171629]">
      <div className="cl-scroll min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pb-4 pt-4">
        <section>
          <h3 className={cx(SECTION_TITLE, 'mb-2')}>Your stats</h3>
          {error ? (
            <p role="alert" className="rounded-2xl border border-amber-300/25 bg-amber-200/5 px-4 py-4 text-sm text-amber-100">{error}</p>
          ) : stats.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[#873FFF]/25 px-4 py-5 text-center text-sm text-[#A7A1C4]">
              Sign in and solve a puzzle to start tracking your progress.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {stats.map(([label, value]) => (
                <div key={label} className="rounded-xl border border-[#873FFF]/15 bg-[#211F3B]/60 px-3 py-2.5">
                  <b className="block text-lg font-semibold text-[#F5F3FF]">{value}</b>
                  <span className="text-xs text-[#A7A1C4]">{label}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {ratingHistory.length > 0 && (
          <section>
            <h3 className={cx(SECTION_TITLE, 'mb-2')}>Rating history</h3>
            <ul className="divide-y divide-white/5 rounded-2xl border border-[#873FFF]/15 bg-[#211F3B]/40">
              {ratingHistory.map(item => {
                const delta = item.ratingAfter - item.ratingBefore;
                return (
                  <li key={item.puzzleId} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[13px]">
                    <span className="truncate text-[#F5F3FF]">{item.puzzleId}</span>
                    <span className="shrink-0 text-[#A7A1C4]">
                      {item.ratingBefore} to {item.ratingAfter}{' '}
                      <span className={cx('font-semibold', delta >= 0 ? 'text-[#8BE36A]' : 'text-[#FF7A93]')}>
                        {delta >= 0 ? `+${delta}` : delta}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {themeStats.length > 0 && (
          <section>
            <h3 className={cx(SECTION_TITLE, 'mb-2')}>Theme practice</h3>
            <ul className="divide-y divide-white/5 rounded-2xl border border-[#873FFF]/15 bg-[#211F3B]/40">
              {themeStats.map(item => (
                <li key={item.theme} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[13px]">
                  <span className="truncate text-[#F5F3FF]">{humanizeTheme(item.theme)}</span>
                  <span className="shrink-0 text-[#A7A1C4]">{item.mistakes} mistakes / {item.attempts} attempts</span>
                </li>
              ))}
            </ul>
          </section>
        )}

      </div>
      {/* pinned so the switch is always visible, however long the stats get */}
      <div className="border-t border-[#873FFF]/15 px-5 py-4">
        <EffectsSwitch />
      </div>
    </div>
  );
}
