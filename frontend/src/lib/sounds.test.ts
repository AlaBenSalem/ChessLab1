import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { chessMoveSoundName, isMuted, setMuted } from './sounds';

describe('shared chess move sounds', () => {
  it('keeps move, capture, check, and checkmate sound classification', () => {
    const normal = new Chess();
    const e4 = normal.move('e4');
    expect(chessMoveSoundName(normal, e4)).toBe('move');

    const capture = new Chess();
    for (const san of ['e4', 'd5']) capture.move(san);
    const exd5 = capture.move('exd5');
    expect(chessMoveSoundName(capture, exd5)).toBe('capture');

    const checkPosition = new Chess('4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1');
    const queenCheck = checkPosition.move({ from: 'e2', to: 'e7' });
    expect(chessMoveSoundName(checkPosition, queenCheck)).toBe('check');

    const matePosition = new Chess();
    for (const san of ['f3', 'e5', 'g4']) matePosition.move(san);
    const queenMate = matePosition.move('Qh4#');
    expect(chessMoveSoundName(matePosition, queenMate)).toBe('checkmate');
  });

  it('preserves the existing global mute preference', () => {
    const wasMuted = isMuted();
    setMuted(true);
    expect(isMuted()).toBe(true);
    setMuted(wasMuted);
  });
});
