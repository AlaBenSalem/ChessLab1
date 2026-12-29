import type { Chess } from 'chess.js';

/** Selects the render/interaction position without writing into normal game state. */
export function selectBoardPosition(
  puzzleActive: boolean,
  puzzlePosition: Chess,
  normalPosition: Chess,
): Chess {
  return puzzleActive ? puzzlePosition : normalPosition;
}
