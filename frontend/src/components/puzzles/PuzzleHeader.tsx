import { Puzzle, TrendingUp, X } from 'lucide-react';
import { FxButton } from './FxButton';

interface PuzzleHeaderProps {
  title: string;
  statsOpen: boolean;
  statsControlsId: string;
  onToggleStats: () => void;
  onExit: () => void;
}

export function PuzzleHeader({ title, statsOpen, statsControlsId, onToggleStats, onExit }: PuzzleHeaderProps) {
  return (
    <header className="flex items-center gap-2.5 border-b border-[#873FFF]/15 px-4 py-4">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[linear-gradient(135deg,#873FFF,#A855F7)] text-white shadow-[0_8px_20px_-8px_rgba(135,63,255,0.9)]">
        <Puzzle size={18} strokeWidth={2.2} aria-hidden="true" />
      </span>
      <h2 title={title} className="min-w-0 flex-1 truncate text-[17px] font-semibold text-[#F5F3FF]">{title}</h2>
      <FxButton
        variant="icon"
        aria-label={statsOpen ? 'Hide your stats' : 'Show your stats'}
        aria-pressed={statsOpen}
        aria-expanded={statsOpen}
        aria-controls={statsControlsId}
        title="Your stats"
        iconFx="bounce"
        icon={<TrendingUp size={18} aria-hidden="true" />}
        onClick={onToggleStats}
      />
      <FxButton
        variant="icon"
        aria-label="Exit puzzle mode"
        title="Exit"
        icon={<X size={18} aria-hidden="true" />}
        onClick={onExit}
      />
    </header>
  );
}
