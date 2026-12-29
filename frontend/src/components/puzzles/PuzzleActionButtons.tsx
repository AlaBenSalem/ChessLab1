import { Calendar, ChevronLeft, ChevronRight, Lightbulb, RotateCcw } from 'lucide-react';
import { FxButton } from './FxButton';

interface Props {
  loading: boolean;
  pending: boolean;
  previousCount: number;
  dailyMode: boolean;
  /** Bump to pulse the Next puzzle button. */
  nextAttentionKey: number;
  onHint: () => void;
  onReset: () => void;
  onNext: () => void;
  onDaily: () => void;
  onPrevious: () => void;
}

export function PuzzleActionButtons({
  loading, pending, previousCount, dailyMode, nextAttentionKey,
  onHint, onReset, onNext, onDaily, onPrevious,
}: Props) {
  const busy = loading || pending;
  return (
    <div className="grid grid-cols-2 gap-2.5">
      <FxButton disabled={busy} onClick={onHint} iconFx="wiggle" icon={<Lightbulb size={16} aria-hidden="true" />}>
        Hint
      </FxButton>
      <FxButton disabled={busy} onClick={onReset} iconFx="spin" icon={<RotateCcw size={16} aria-hidden="true" />}>
        Reset
      </FxButton>

      <FxButton
        variant="primary"
        disabled={busy}
        onClick={onNext}
        attentionKey={nextAttentionKey}
        iconFx="nudgeRight"
        iconPosition="end"
        icon={<ChevronRight size={18} strokeWidth={2.4} aria-hidden="true" />}
      >
        Next puzzle
      </FxButton>
      <FxButton
        disabled={busy}
        onClick={onDaily}
        aria-pressed={dailyMode}
        iconFx="bounce"
        icon={<Calendar size={16} aria-hidden="true" />}
      >
        Daily puzzle
      </FxButton>

      <FxButton
        className="col-span-2"
        disabled={busy || previousCount === 0}
        onClick={onPrevious}
        iconFx="nudgeLeft"
        icon={<ChevronLeft size={18} aria-hidden="true" />}
      >
        Previous puzzle
      </FxButton>
    </div>
  );
}
