import { Check, Loader, X } from 'lucide-react';
import type { PuzzleAttempt } from '../../lib/puzzlesApi';
import { cx, SECTION_TITLE } from './ui';

function status(item: PuzzleAttempt) {
  if (item.isSolved) return { label: 'Solved', color: 'text-[#8BE36A]', icon: <Check size={13} strokeWidth={3} aria-hidden="true" /> };
  if (item.isAbandoned) return { label: 'Failed', color: 'text-[#FF7A93]', icon: <X size={13} strokeWidth={3} aria-hidden="true" /> };
  return { label: 'In progress', color: 'text-[#FFC247]', icon: <Loader size={13} aria-hidden="true" /> };
}

export function RecentAttempts({ attempts }: { attempts: PuzzleAttempt[] }) {
  const visible = attempts.slice(0, 8);
  return (
    <section>
      <h3 className={cx(SECTION_TITLE, 'mb-2')}>Recent attempts</h3>
      {visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#873FFF]/25 px-4 py-5 text-center">
          <p className="text-sm font-medium text-[#F5F3FF]">No attempts yet</p>
          <p className="mt-1 text-xs text-[#A7A1C4]">Puzzles you play will show up here.</p>
        </div>
      ) : (
        <ul className="divide-y divide-white/5 rounded-2xl border border-[#873FFF]/15 bg-[#211F3B]/40">
          {visible.map(item => {
            const state = status(item);
            return (
              <li key={item.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[13px]">
                <span className="min-w-0 truncate text-[#F5F3FF]">{item.puzzleId}</span>
                <span className={cx('inline-flex shrink-0 items-center gap-1.5 font-medium', state.color)}>
                  {state.icon}
                  {state.label}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
