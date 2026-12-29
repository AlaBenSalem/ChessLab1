import type { HapticKind } from '../../lib/haptic';

export type FeedbackTone = 'info' | 'loading' | 'correct' | 'solved' | 'error' | 'warning';

export interface FeedbackInput {
  message: string;
  loading: boolean;
  pending: boolean;
  solved: boolean;
}

/*
 * usePuzzleMode reports progress through plain message strings. These helpers
 * read them without touching the hook. If you reword a message in the hook,
 * update the patterns here.
 */
const SOLVED_MESSAGE = 'Puzzle solved!';

export function getFeedbackTone({ message, loading, pending, solved }: FeedbackInput): FeedbackTone {
  if (loading || pending) return 'loading';
  if (/^not quite/i.test(message)) return 'error';
  if (solved) return 'solved';
  if (/^correct/i.test(message)) return 'correct';
  if (/unavailable|could not/i.test(message)) return 'error';
  if (/^sign in/i.test(message)) return 'warning';
  return 'info';
}

/** The moment-in-time event a message announces, used for haptics and confetti. */
export function getFeedbackEvent(message: string): HapticKind | null {
  if (message === SOLVED_MESSAGE) return 'solved';
  if (/^not quite/i.test(message)) return 'error';
  if (/^correct/i.test(message)) return 'success';
  if (/unavailable|could not/i.test(message)) return 'error';
  if (/^sign in/i.test(message)) return 'warning';
  return null;
}

export const DIFFICULTY_OPTIONS = [
  { value: 'all', label: 'All ratings' },
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
] as const;

export function difficultyLabel(value: string): string {
  return DIFFICULTY_OPTIONS.find(option => option.value === value)?.label ?? value;
}

/** "mateIn2" -> "Mate in 2", "kingsideAttack" -> "Kingside attack". */
export function humanizeTheme(theme: string): string {
  const spaced = theme.replace(/([a-z])([A-Z0-9])/g, '$1 $2').toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}
