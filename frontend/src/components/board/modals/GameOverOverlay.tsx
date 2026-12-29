import { useEffect } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Check, LoaderCircle, RotateCcw, Trophy, X } from 'lucide-react';
import type { SavedGame } from '../../../lib/gamesApi';
import type { CelebrationStats } from '../../../lib/gameCelebration';
import { useCountUp } from '../../puzzles/useCountUp';
import { MoveBadge } from '../../badges/MoveBadge';

interface Props {
  open: boolean;
  title: string;
  reason: string;
  moveCount: number;
  duration: string;
  ratingSnapshot?: SavedGame['ratingSnapshot'];
  ratingPending?: boolean;
  ratingError?: string | null;
  stats?: CelebrationStats | null;
  quickStatus?: 'pending' | 'analyzing' | 'complete' | 'unavailable' | 'idle';
  quickProgress?: number;
  quickError?: string | null;
  quickStage?: 'quick' | 'full';
  quickPartial?: boolean;
  analyzedPlies?: number;
  totalPlies?: number;
  onRetryQuick?: () => void;
  showRematch: boolean;
  onClose: () => void;
  onReview: () => void;
  onNewGame: () => void;
  onRematch: () => void;
  onRetrySave: () => void;
}

const easeMotion = { type: 'spring' as const, stiffness: 280, damping: 24 };

export function GameOverOverlay({
  open,
  title,
  reason,
  moveCount,
  duration,
  ratingSnapshot,
  ratingPending = false,
  ratingError,
  stats,
  quickStatus = 'idle',
  quickProgress = 0,
  quickError,
  quickStage = 'quick',
  quickPartial = false,
  analyzedPlies = 0,
  totalPlies = 0,
  showRematch,
  onClose,
  onReview,
  onNewGame,
  onRematch,
  onRetrySave,
  onRetryQuick,
}: Props) {
  const reduceMotion = useReducedMotion() ?? false;
  const displayedRating = useCountUp(ratingSnapshot?.playerRatingAfter);

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <motion.div
      className="fixed inset-0 z-50 grid place-items-center overflow-y-auto overscroll-contain bg-black/75 p-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:p-5"
      role="presentation"
      initial={reduceMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={reduceMotion ? undefined : { opacity: 0 }}
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-over-title"
        aria-describedby="game-over-reason"
        initial={reduceMotion ? false : { opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={reduceMotion ? { duration: 0 } : easeMotion}
        className="relative my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-lg min-w-0 overflow-y-auto overscroll-contain rounded-3xl border border-amber-200/15 bg-[radial-gradient(ellipse_at_top,rgba(120,75,26,0.22),transparent_52%),#1d1c1a] p-5 shadow-[0_28px_100px_rgba(0,0,0,0.7)] sm:max-h-[calc(100dvh-2.5rem)] sm:p-7"
      >
        <button type="button" onClick={onClose} aria-label="Close game result" className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full text-stone-400 transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300">
          <X size={19} />
        </button>

        <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl border border-amber-300/25 bg-amber-300/10 text-amber-200 shadow-[0_0_34px_rgba(245,158,11,0.12)]">
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, scale: 0.55, rotate: -18 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={reduceMotion ? { duration: 0 } : { ...easeMotion, delay: 0.08 }}
          >
            <Trophy size={34} strokeWidth={1.8} aria-hidden />
          </motion.div>
        </div>

        <h2 id="game-over-title" className="mt-4 text-center text-3xl font-black tracking-tight text-white sm:text-4xl">{title}</h2>
        <p id="game-over-reason" className="mt-1 text-center text-sm font-semibold text-amber-200/90">{reason}</p>
        <p className="mt-2 text-center text-xs tabular-nums text-stone-500">{moveCount} moves <span className="px-1.5 text-stone-700">·</span> {duration}</p>

        {ratingSnapshot && (
          <div className={`mt-5 rounded-2xl border px-4 py-3 text-center ${ratingSnapshot.ratingChange > 0 ? 'border-emerald-300/25 bg-emerald-400/[0.08] shadow-[0_0_28px_rgba(52,211,153,0.1)]' : ratingSnapshot.ratingChange < 0 ? 'border-rose-300/25 bg-rose-400/[0.08] shadow-[0_0_28px_rgba(251,113,133,0.1)]' : 'border-white/10 bg-white/[0.035]'}`}>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-stone-400">Computer ELO</p>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
              <span className="text-sm font-semibold tabular-nums text-stone-300">{ratingSnapshot.playerRatingBefore} <span className="text-stone-600">→</span></span>
              <span className="text-2xl font-black tabular-nums text-white">{displayedRating}</span>
              <span className={`text-sm font-extrabold tabular-nums ${ratingSnapshot.ratingChange > 0 ? 'text-emerald-300' : ratingSnapshot.ratingChange < 0 ? 'text-rose-300' : 'text-stone-300'}`}>
                {ratingSnapshot.ratingChange > 0 ? '+' : ''}{ratingSnapshot.ratingChange}
              </span>
            </div>
            {ratingSnapshot.provisional && <p className="mt-1 text-[11px] font-medium text-amber-200/80">Provisional rating</p>}
          </div>
        )}
        {!ratingSnapshot && ratingPending && (
          <div className="mt-5 flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.035] px-3 py-3 text-sm text-stone-300" role="status">
            <LoaderCircle size={16} className="animate-spin" aria-hidden /> Saving game and confirming Computer ELO…
          </div>
        )}
        {!ratingSnapshot && ratingError && (
          <div className="mt-5 rounded-xl border border-rose-300/20 bg-rose-400/[0.07] px-3 py-3 text-center text-sm text-rose-200" role="alert">
            <p>{ratingError}</p>
            <button type="button" onClick={onRetrySave} className="mt-2 rounded-lg border border-rose-200/25 px-3 py-1.5 text-xs font-bold hover:bg-rose-200/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-200">Retry save</button>
          </div>
        )}

        {stats && (
          <section className="mt-5" aria-label="Game analysis summary">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-stone-400">{quickStage === 'full' ? 'Game Review' : 'Quick Analysis'}</p>
              <p className="text-[10px] tabular-nums text-stone-500">{quickStage === 'quick' && quickPartial ? `${analyzedPlies}/${totalPlies} moves sampled` : 'Move classifications'}</p>
            </div>
            <div className="grid grid-cols-3 gap-2" aria-label="Brilliant, best, and blunder move counts">
              <Stat label="Brilliant" value={stats.brilliant} kind="brilliant" />
              <Stat label="Best" value={stats.best} kind="best" />
              <Stat label="Blunder" value={stats.blunder} kind="blunder" />
            </div>
            <div className="mt-2 flex items-center justify-center gap-3 text-[10px] text-stone-400">
              <span>{quickStage === 'quick' ? 'Estimated accuracy' : 'Review accuracy'}</span>
              <span>White {stats.whiteAccuracy.toFixed(1)}%</span>
              <span>Black {stats.blackAccuracy.toFixed(1)}%</span>
            </div>
          </section>
        )}
        {!stats && quickStatus === 'pending' && <p className="mt-5 text-center text-xs text-stone-400" role="status">Quick analysis pending</p>}
        {!stats && quickStatus === 'analyzing' && <div className="mt-5" role="status"><div className="mb-1 flex justify-between text-xs text-stone-400"><span>Quick analysis in progress</span><span>{Math.round(quickProgress)}%</span></div><div className="h-1.5 overflow-hidden rounded-full bg-black/40"><motion.div className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400" animate={{ width: `${Math.max(0, Math.min(100, quickProgress))}%` }} /></div></div>}
        {quickStatus === 'unavailable' && <div className="mt-5 text-center text-xs text-amber-200" role="status"><p>{quickError ?? 'Quick analysis is unavailable.'}</p><button type="button" onClick={onRetryQuick} className="mt-1 underline hover:text-amber-100">Retry quick analysis</button></div>}

        <div className={`mt-6 grid gap-2 ${showRematch ? 'grid-cols-2' : 'grid-cols-1'}`}>
          <ActionButton onClick={onReview} primary reduceMotion={reduceMotion}><Check size={17} />Review Game</ActionButton>
          <ActionButton onClick={onNewGame} reduceMotion={reduceMotion}><RotateCcw size={16} />New Game</ActionButton>
          {showRematch && <ActionButton onClick={onRematch} reduceMotion={reduceMotion} className="col-span-2"><RotateCcw size={16} />Rematch</ActionButton>}
        </div>
      </motion.section>
    </motion.div>
  );
}

function Stat({ label, value, kind }: { label: string; value: number; kind: 'brilliant' | 'best' | 'blunder' }) {
  const toneClass = { brilliant: 'text-teal-300', best: 'text-emerald-300', blunder: 'text-rose-300' }[kind];
  const count = useCountUp(value);
  return <div className="flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.07] bg-black/20 px-1.5 py-2 sm:gap-2 sm:px-2">
    <MoveBadge kind={kind} size="list" />
    <div className="min-w-0 text-center"><p className={`text-xl font-black tabular-nums sm:text-2xl ${toneClass}`}>{count}</p><p className="text-[9px] font-semibold text-stone-400 sm:text-[10px]">{label}</p></div>
  </div>;
}

function ActionButton({ children, onClick, primary = false, reduceMotion, className = '' }: {
  children: React.ReactNode;
  onClick: () => void;
  primary?: boolean;
  reduceMotion: boolean;
  className?: string;
}) {
  return <motion.button
    type="button"
    onClick={onClick}
    whileHover={reduceMotion ? undefined : { y: -2, scale: 1.01 }}
    whileTap={reduceMotion ? undefined : { scale: 0.97 }}
    transition={{ type: 'spring', stiffness: 480, damping: 28 }}
    className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200 ${primary ? 'bg-amber-300 text-stone-950 shadow-[0_6px_22px_rgba(245,158,11,0.18)] hover:bg-amber-200' : 'border border-white/10 bg-white/[0.05] text-stone-100 hover:bg-white/10'} ${className}`}
  >{children}</motion.button>;
}
