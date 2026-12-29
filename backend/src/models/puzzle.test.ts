import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parsePuzzleCsvRow, toPublicPuzzle } from './puzzle.js';

const sample = {
  PuzzleId: '00008', FEN: 'r6k/pp2r2p/4Rp1Q/3p4/8/1N1P2R1/PqP2bPP/7K b - - 0 24',
  Moves: 'f2g3 e6e7 b2b1 b3c1 b1c1 h6c1', Rating: '1819', RatingDeviation: '77',
  Popularity: '95', NbPlays: '10446', Themes: 'crushing hangingPiece long middlegame', OpeningTags: '',
};

describe('puzzle parsing', () => {
  it('applies Lichess setup move and keeps solution private in public puzzle shape', () => {
    const puzzle = parsePuzzleCsvRow(sample);
    assert.equal(puzzle.setupMove, 'f2g3');
    assert.equal(puzzle.solutionMoves[0], 'e6e7');
    assert.notEqual(puzzle.fen, puzzle.initialFen);
    assert.equal('solutionMoves' in toPublicPuzzle(puzzle), false);
  });
  it('rejects illegal UCI sequences', () => {
    assert.throws(() => parsePuzzleCsvRow({ ...sample, Moves: 'a1a8' }));
  });
});
