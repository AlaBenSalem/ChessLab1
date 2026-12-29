import { beforeEach, describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { useGameStore } from '../store/gameStore';
import { selectBoardPosition } from './boardMode';

describe('central board puzzle state isolation', () => {
  beforeEach(() => useGameStore.getState().resetGame());

  it('switches the central board to an independent puzzle position and restores the normal game position', () => {
    const normal = useGameStore.getState();
    normal.movePiece('e2', 'e4');
    normal.movePiece('e7', 'e5');
    const normalSnapshot = useGameStore.getState();
    const puzzle = new Chess();
    puzzle.move('d4');
    puzzle.move('d5');

    expect(selectBoardPosition(true, puzzle, normalSnapshot.chess)).toBe(puzzle);
    expect(puzzle.fen()).not.toBe(normalSnapshot.fen);
    expect(useGameStore.getState()).toBe(normalSnapshot);
    expect(useGameStore.getState().moves.map(({ san }) => san)).toEqual(['e4', 'e5']);
    expect(selectBoardPosition(false, puzzle, useGameStore.getState().chess)).toBe(normalSnapshot.chess);
    expect(useGameStore.getState().fen).toBe(normalSnapshot.fen);
  });
});
