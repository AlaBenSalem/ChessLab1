import { describe, expect, it } from 'vitest';
import {
  classifyLoss,
  classifyMove,
  isBrilliantMove,
  isGreatMove,
  isMissMove,
  materialSwingFromPrincipalVariation,
  isPieceSacrifice,
  minSacrificeValue,
  expectedPoints,
  withOfferedPieceCapture,
} from './classification';

describe('central review move classification', () => {
  it('recognizes a critical best move only when the second engine line is clearly weaker', () => {
    const signals = {
      rating: 1200,
      bestEp: 0.72,
      playedEp: 0.72,
      loss: 0,
      isBestMove: true,
      secondBestEp: 0.5,
      opponentLoss: 0,
      isRecapture: false,
    };

    expect(isGreatMove(signals)).toBe(true);
    expect(classifyMove({ loss: 0, isBook: false, isBrilliant: false, isGreat: true, isBestMove: true, isMiss: false })).toBe('great');
    expect(isGreatMove({ ...signals, secondBestEp: 0.68 })).toBe(false);
  });

  it('rejects a large score gap when both engine lines still hold a winning outcome', () => {
    expect(isGreatMove({
      rating: 1500,
      bestEp: 0.9,
      playedEp: 0.9,
      loss: 0,
      isBestMove: true,
      secondBestEp: 0.72,
      opponentLoss: 0,
      isRecapture: false,
    })).toBe(false);
  });

  it('does not call an already-lost position or a routine recapture Great', () => {
    const signals = {
      rating: 1200,
      bestEp: 0.2,
      playedEp: 0.2,
      loss: 0,
      isBestMove: true,
      secondBestEp: 0.01,
      opponentLoss: 0,
      isRecapture: false,
    };
    expect(isGreatMove(signals)).toBe(false);
    expect(isGreatMove({ ...signals, bestEp: 0.72, playedEp: 0.72, secondBestEp: 0.5, isRecapture: true })).toBe(false);
  });

  it('recognizes a Great move that changes the outcome after the opponent blunders', () => {
    const signals = {
      rating: 1500,
      bestEp: 0.74,
      playedEp: 0.74,
      loss: 0,
      isBestMove: true,
      secondBestEp: 0.63,
      opponentLoss: 0.12,
      opponentBestEp: 0.58,
      isRecapture: false,
    };
    expect(isGreatMove(signals)).toBe(true);
    expect(isGreatMove({ ...signals, opponentLoss: 0 })).toBe(false);
    expect(isGreatMove({ ...signals, opponentBestEp: 0.68 })).toBe(false);
    expect(isGreatMove({ ...signals, secondBestEp: 0.70 })).toBe(false);
    expect(isGreatMove({ ...signals, isBestMove: false })).toBe(false);
  });

  it('marks Miss only when the opponent first gave away a winning opportunity', () => {
    const signals = {
      rating: 1500,
      bestEp: 0.82,
      playedEp: 0.48,
      loss: 0.34,
      isBestMove: false,
      opponentLoss: 0.08,
      isRecapture: false,
    };
    expect(isMissMove(signals)).toBe(true);
    expect(isMissMove({ ...signals, opponentLoss: 0 })).toBe(false);
    expect(isMissMove({ ...signals, playedEp: 0.72 })).toBe(false);
    expect(isMissMove({ ...signals, bestEp: 0.6 })).toBe(false);
  });

  it('requires a sound, near-best material sacrifice for Brilliant', () => {
    const signals = {
      rating: 1500,
      bestEp: 0.72,
      playedEp: 0.71,
      loss: 0.01,
      isBestMove: true,
      secondBestEp: 0.6,
      opponentLoss: 0,
      isRecapture: false,
      material: { before: 0, after: -3, lowest: -3 },
    };
    expect(isBrilliantMove(signals)).toBe(true);
    expect(isBrilliantMove({ ...signals, playedEp: 0.3 })).toBe(false);
    expect(isBrilliantMove({ ...signals, isBestMove: false })).toBe(false);
    expect(isBrilliantMove({ ...signals, material: { before: 0, after: 0, lowest: 0 } })).toBe(false);
    expect(isBrilliantMove({ ...signals, secondBestEp: undefined })).toBe(false);
  });

  it('measures a piece capture after a forcing detour and allows exchange sacrifices', () => {
    const operaNxb5 = 'rn2kb1r/p3qppp/2p2n2/1p2p1B1/2B1P3/1QN5/PPP2PPP/R3K2R w KQkq - 0 10';
    const operaLine = [
      'c3b5', 'e7b4', 'b3b4', 'f8b4', 'c2c3', 'c6b5', 'c4b5',
    ];
    const delayedCapture = materialSwingFromPrincipalVariation(operaNxb5, operaLine, 'w');
    expect(delayedCapture).toMatchObject({
      sacrificedPiece: 'n',
      capturedAtPly: 5,
      afterCandidate: 1,
      before: 0,
      lowest: -2,
      recaptured: true,
    });
    expect(isPieceSacrifice(delayedCapture!)).toBe(true);
    expect(minSacrificeValue(1500)).toBe(2);

    const operaRxd7 = '3rkb1r/p2nqppp/5n2/1B2p1B1/4P3/1Q6/PPP2PPP/2KR3R w k - 3 13';
    const exchangeSacrifice = materialSwingFromPrincipalVariation(
      operaRxd7,
      ['d1d7', 'f6d7', 'g5e7', 'f8e7'],
      'w',
    );
    expect(exchangeSacrifice).toMatchObject({
      sacrificedPiece: 'r',
      capturedAtPly: 1,
      before: -1,
      lowest: -3,
    });
    expect(isPieceSacrifice(exchangeSacrifice!)).toBe(true);
  });

  it('does not call a move a sacrifice when its moved piece escapes or is only a pawn', () => {
    const fen = '1r2k3/8/8/8/8/8/8/3NK3 w - - 0 1';
    const escaped = materialSwingFromPrincipalVariation(fen, ['d1b2', 'e8f8', 'b2c4'], 'w');
    expect(escaped?.sacrificedPiece).toBeNull();
    expect(isPieceSacrifice(escaped!)).toBe(false);

    const pawnSac = materialSwingFromPrincipalVariation(
      '1r2k3/8/8/8/8/8/1P6/4K3 w - - 0 1',
      ['b2b4', 'b8b4'],
      'w',
    );
    expect(pawnSac?.sacrificedPiece).toBe('p');
    expect(isPieceSacrifice(pawnSac!)).toBe(false);
  });

  it('does not call an equal piece trade a sacrifice after the immediate recapture', () => {
    const carlsenAnand = 'rnbqk2r/1p1p1ppp/p3pn2/8/1bPNP3/2NQ4/PP3PPP/R1B1KB1R b KQkq - 4 7';
    const equalKnightTrade = materialSwingFromPrincipalVariation(
      carlsenAnand,
      ['b8c6', 'd4c6', 'd7c6'],
      'b',
    );
    expect(equalKnightTrade).toMatchObject({
      before: 0,
      afterCandidate: 0,
      after: 0,
      lowest: -3,
      sacrificedPiece: 'n',
      capturedAtPly: 1,
      recaptured: true,
    });
    expect(isPieceSacrifice(equalKnightTrade!, 1500)).toBe(false);
  });

  it('follows an offered piece after it moves and separates sacrifices from favorable exchanges', () => {
    const kasparovTopalov = 'b2r3r/k4p1p/p2q1np1/NppP4/3p1Q2/P4PPB/1PP4P/1K1RR3 w - - 1 24';
    const acceptedRookSacrifice = materialSwingFromPrincipalVariation(
      kasparovTopalov,
      ['d1d4', 'c5d4', 'e1e7'],
      'w',
    );
    expect(acceptedRookSacrifice).toMatchObject({
      before: 0,
      afterCandidate: 1,
      sacrificedPiece: 'r',
      capturedAtPly: 1,
      recaptured: false,
    });
    expect(isPieceSacrifice(acceptedRookSacrifice!, 1500)).toBe(true);

    const carlsenAnand = 'r7/1k1r1p2/1pb1p1np/2p1P2R/2P1B1R1/p1P2P2/P3K1P1/2B5 w - - 9 33';
    const favorableExchange = materialSwingFromPrincipalVariation(
      carlsenAnand,
      ['e4g6', 'f7g6', 'g4g6'],
      'w',
    );
    expect(favorableExchange).toMatchObject({
      sacrificedPiece: 'b',
      capturedAtPly: 1,
      recaptured: true,
      after: 1,
    });
    expect(isPieceSacrifice(favorableExchange!, 1500)).toBe(false);
  });

  it('recognizes an accepted queen offer that is not immediately recaptured', () => {
    const quietOffer = { before: 0, afterCandidate: 0, after: 0, lowest: 0 };
    const acceptedQueenOffer = withOfferedPieceCapture(quietOffer, 'q', false);
    expect(acceptedQueenOffer?.offeredPiece).toBe('q');
    expect(isPieceSacrifice(acceptedQueenOffer!, 1500)).toBe(true);
    expect(withOfferedPieceCapture(quietOffer, 'q', true)).toBe(quietOffer);
    expect(withOfferedPieceCapture(quietOffer, 'q', false, true)).toBe(quietOffer);
    expect(withOfferedPieceCapture(quietOffer, 'p', false)).toBe(quietOffer);

    const brilliantOffer = isBrilliantMove({
      rating: 1500,
      bestEp: 0.72,
      playedEp: 0.72,
      loss: 0,
      isBestMove: true,
      secondBestEp: 0.6,
      opponentLoss: 0,
      isRecapture: false,
      material: acceptedQueenOffer!,
    });
    expect(brilliantOffer).toBe(true);
  });

  it('measures an immediate material sacrifice from the played move line', () => {
    const fen = '1r2k3/8/8/8/8/8/8/3NK3 w - - 0 1';
    expect(materialSwingFromPrincipalVariation(fen, ['d1b2', 'b8b2'], 'w')).toMatchObject({
      before: -2,
      after: -5,
      lowest: -5,
      sacrificedPiece: 'n',
      capturedAtPly: 1,
    });
    expect(materialSwingFromPrincipalVariation(fen, ['not-a-move'], 'w')).toBeNull();
  });

  it('uses the published expected-points loss bands', () => {
    expect([0, 0.02, 0.05, 0.1, 0.2].map(classifyLoss)).toEqual([
      'excellent', 'excellent', 'good', 'inaccuracy', 'mistake',
    ]);
    expect(classifyLoss(0.201)).toBe('blunder');
  });

  it('keeps book and forced labels explicit and scales expected points by strength', () => {
    expect(classifyMove({
      loss: 0.8, isBook: true, isForced: true, isBrilliant: false,
      isGreat: false, isBestMove: false, isMiss: true,
    })).toBe('book');
    expect(classifyMove({
      loss: 0, isBook: false, isForced: true, isBrilliant: true,
      isGreat: true, isBestMove: true, isMiss: false,
    })).toBe('forced');
    expect(expectedPoints({ cp: 500 }, 2400)).toBeGreaterThan(expectedPoints({ cp: 500 }, 600));
  });
});
