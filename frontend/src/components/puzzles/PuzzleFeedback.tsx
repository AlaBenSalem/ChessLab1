import { useEffect, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import { Check, Info, Lightbulb, Loader, Sparkles, X } from 'lucide-react';
import type { FeedbackTone } from './feedback';
import { playFx } from './fx';
import { cx } from './ui';

interface Props {
  tone: FeedbackTone;
  message: string;
  hint?: string | null;
  cardRef?: RefObject<HTMLDivElement | null>;
}

const TONES: Record<FeedbackTone, { card: string; tile: string; icon: ReactNode }> = {
  info: {
    card: 'border-[#873FFF]/25 bg-[#873FFF]/10',
    tile: 'bg-[#873FFF]/25 text-[#C4B5FD]',
    icon: <Info size={18} aria-hidden="true" />,
  },
  loading: {
    card: 'border-[#873FFF]/25 bg-[#873FFF]/10',
    tile: 'bg-[#873FFF]/25 text-[#C4B5FD]',
    icon: <Loader size={18} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />,
  },
  correct: {
    card: 'border-[#8BE36A]/35 bg-[#8BE36A]/10',
    tile: 'bg-[#8BE36A]/20 text-[#8BE36A]',
    icon: <Check size={18} strokeWidth={3} aria-hidden="true" />,
  },
  solved: {
    card: 'border-[#8BE36A]/45 bg-[#8BE36A]/12 shadow-[0_0_30px_-12px_rgba(139,227,106,0.7)]',
    tile: 'bg-[#8BE36A]/25 text-[#8BE36A]',
    icon: <Sparkles size={18} aria-hidden="true" />,
  },
  error: {
    card: 'border-[#FF7A93]/40 bg-[#FF7A93]/10',
    tile: 'bg-[#FF7A93]/20 text-[#FF7A93]',
    icon: <X size={18} strokeWidth={3} aria-hidden="true" />,
  },
  warning: {
    card: 'border-[#FFC247]/40 bg-[#FFC247]/10',
    tile: 'bg-[#FFC247]/20 text-[#FFC247]',
    icon: <Info size={18} aria-hidden="true" />,
  },
};

export function PuzzleFeedback({ tone, message, hint, cardRef }: Props) {
  const fallbackRef = useRef<HTMLDivElement>(null);
  const ref = cardRef ?? fallbackRef;
  const hintRef = useRef<HTMLDivElement>(null);
  const lastMessage = useRef(message);
  const lastHint = useRef(hint);
  const style = TONES[tone];

  useEffect(() => {
    if (lastMessage.current !== message) playFx(ref.current, tone === 'error' ? 'shake' : 'pop');
    lastMessage.current = message;
  }, [message, tone, ref]);

  useEffect(() => {
    if (hint && lastHint.current !== hint) playFx(hintRef.current, 'pop');
    lastHint.current = hint;
  }, [hint]);

  return (
    <div className="space-y-2">
      <div
        ref={ref}
        className={cx('flex items-center gap-3 rounded-2xl border p-3.5 transition-colors duration-300', style.card)}
      >
        <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors duration-300', style.tile)}>
          {style.icon}
        </span>
        <p role="status" aria-live="polite" className="min-w-0 flex-1 text-sm leading-snug text-[#F5F3FF]">
          {message}
        </p>
      </div>

      {hint && (
        <div ref={hintRef} className="flex items-start gap-2.5 rounded-xl border border-[#FFC247]/30 bg-[#FFC247]/8 px-3.5 py-3">
          <Lightbulb size={16} className="mt-0.5 shrink-0 text-[#FFC247]" aria-hidden="true" />
          <p className="text-sm leading-snug text-[#FFE3A3]">
            <span className="font-semibold">Hint:</span> {hint}
          </p>
        </div>
      )}
    </div>
  );
}
