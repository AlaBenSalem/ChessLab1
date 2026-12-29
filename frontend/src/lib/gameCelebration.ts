import type { Chess, Color } from 'chess.js';
import type { PlayerAccuracyReport } from '../hooks/useGameAnalysis';
import type { ComputerOutcome } from './gameResult';

export function getCelebrationTitle(input: {
  computerMode: boolean;
  outcome: ComputerOutcome;
  result: string;
  playerColor: Color;
  winnerColor: Color | null;
}): string {
  if (input.result === '1/2-1/2' || input.outcome === 'draw') return 'Draw!';
  if (input.computerMode) {
    if (input.outcome === 'engine-win') return 'You Lost!';
    if (input.outcome === 'player-win') return 'You Won!';
    return input.winnerColor === input.playerColor ? 'You Won!' : 'You Lost!';
  }
  return input.result === '1-0' ? 'White Won!' : 'Black Won!';
}

export function getTerminationReason(position: Chess, resultText: string): string {
  const result = resultText.toLowerCase();
  if (result.includes('resignation')) return 'By Resignation';
  if (result.includes('time')) return 'By Timeout';
  if (result.includes('agreement')) return 'By Draw Agreement';
  if (position.isCheckmate()) return 'By Checkmate';
  if (position.isStalemate()) return 'By Stalemate';
  if (position.isInsufficientMaterial()) return 'By Insufficient Material';
  if (position.isThreefoldRepetition()) return 'By Threefold Repetition';
  if (position.isDrawByFiftyMoves()) return 'By Fifty-Move Rule';
  if (position.isDraw()) return 'By Draw';
  return 'Game Complete';
}

export interface CelebrationStats {
  brilliant: number;
  best: number;
  blunder: number;
  whiteAccuracy: number;
  blackAccuracy: number;
}

/** Counts are shown only when the existing game review has already produced them. */
export function getCelebrationStats(
  white: PlayerAccuracyReport | null | undefined,
  black: PlayerAccuracyReport | null | undefined,
): CelebrationStats | null {
  if (!white || !black) return null;
  return {
    brilliant: white.counts.brilliant + black.counts.brilliant,
    best: white.counts.best + black.counts.best,
    blunder: white.counts.blunder + black.counts.blunder,
    whiteAccuracy: white.accuracy,
    blackAccuracy: black.accuracy,
  };
}
