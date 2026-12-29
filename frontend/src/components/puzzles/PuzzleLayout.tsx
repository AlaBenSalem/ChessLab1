import type { ReactNode } from 'react';
import { cx } from './ui';

interface Props {
  /** Your existing sidebar, unchanged. */
  sidebar: ReactNode;
  /** <PuzzleIntroPanel /> */
  intro: ReactNode;
  /** <PuzzleBoardFrame> wrapping your existing board */
  board: ReactNode;
  /** <PuzzleSidePanel /> */
  panel: ReactNode;
  className?: string;
}

/**
 * Full-screen shell: sidebar | intro | board | training panel.
 * Desktop and laptop fit exactly 100vh. Below 1024px everything stacks
 * (board first) and the page scrolls normally.
 */
export function PuzzleLayout({ sidebar, intro, board, panel, className }: Props) {
  return (
    <div
      className={cx(
        'cl-font flex h-[100dvh] w-full overflow-hidden bg-[#0D0C18] text-[#F5F3FF]',
        'max-lg:h-auto max-lg:min-h-[100dvh] max-lg:overflow-visible',
        className,
      )}
    >
      <aside className="sticky top-0 z-40 h-[100dvh] w-14 shrink-0 border-r border-white/5 bg-[#10101D] md:w-[72px]">
        {sidebar}
      </aside>

      <main
        className={cx(
          'grid min-h-0 min-w-0 flex-1 grid-cols-1 gap-4 p-3 sm:p-4',
          'lg:grid-cols-[clamp(260px,24vw,380px)_minmax(0,1fr)_clamp(280px,24vw,370px)] lg:grid-rows-[minmax(0,1fr)] lg:gap-5 lg:p-5',
        )}
      >
        <div className="order-3 flex min-h-[320px] min-w-0 flex-col lg:order-1 lg:min-h-0">{intro}</div>
        <div className="order-1 min-h-0 min-w-0 lg:order-2">{board}</div>
        <div className="order-2 flex min-h-0 min-w-0 flex-col lg:order-3">{panel}</div>
      </main>
    </div>
  );
}
