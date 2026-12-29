import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { getCelebrationStats, getCelebrationTitle, getTerminationReason } from './gameCelebration';
import type { PlayerAccuracyReport } from '../hooks/useGameAnalysis';

describe('game celebration result', () => {
  it('shows win, loss, and draw titles for computer games', () => {
    expect(getCelebrationTitle({ computerMode: true, outcome: 'player-win', result: '1-0', playerColor: 'w', winnerColor: 'w' })).toBe('You Won!');
    expect(getCelebrationTitle({ computerMode: true, outcome: 'engine-win', result: '0-1', playerColor: 'w', winnerColor: 'b' })).toBe('You Lost!');
    expect(getCelebrationTitle({ computerMode: true, outcome: 'draw', result: '1/2-1/2', playerColor: 'w', winnerColor: null })).toBe('Draw!');
  });

  it('labels the winner in local games without implying a single human player', () => {
    expect(getCelebrationTitle({ computerMode: false, outcome: null, result: '1-0', playerColor: 'w', winnerColor: 'w' })).toBe('White Won!');
    expect(getCelebrationTitle({ computerMode: false, outcome: null, result: '0-1', playerColor: 'w', winnerColor: 'b' })).toBe('Black Won!');
  });

  it('recognizes supported termination reasons', () => {
    expect(getTerminationReason(new Chess(), 'You win by resignation')).toBe('By Resignation');
    expect(getTerminationReason(new Chess(), 'Stockfish wins on time')).toBe('By Timeout');
    expect(getTerminationReason(new Chess(), 'Draw by agreement')).toBe('By Draw Agreement');
    const mate = new Chess();
    ['f3', 'e5', 'g4', 'Qh4#'].forEach(move => mate.move(move));
    expect(getTerminationReason(mate, '')).toBe('By Checkmate');
    expect(getTerminationReason(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'), '')).toBe('By Stalemate');
    expect(getTerminationReason(new Chess('7k/8/8/8/8/8/8/7K w - - 0 1'), '')).toBe('By Insufficient Material');
    const repetition = new Chess();
    ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8'].forEach(move => repetition.move(move));
    expect(getTerminationReason(repetition, '')).toBe('By Threefold Repetition');
    expect(getTerminationReason(new Chess('7k/8/8/8/8/8/6K1/R7 w - - 100 51'), '')).toBe('By Fifty-Move Rule');
    expect(getTerminationReason(new Chess(), '')).toBe('Game Complete');
  });

  it('only derives performance cards from existing review reports', () => {
    expect(getCelebrationStats(undefined, undefined)).toBeNull();
    const report = (best: number, brilliant: number, blunder: number) => ({
      accuracy: 80, totalMoves: 4, counts: { best, brilliant, blunder }, missedWins: 0, averageCentipawnLoss: 0,
    }) as unknown as PlayerAccuracyReport;
    expect(getCelebrationStats(report(2, 1, 1), report(1, 2, 0))).toEqual({ brilliant: 3, best: 3, blunder: 1, whiteAccuracy: 80, blackAccuracy: 80 });
  });
});
