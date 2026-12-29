import { describe, expect, it } from 'vitest';
import type { EngineEvaluation } from '../engine/StockfishEngine';
import type { GameAnalysisResult } from './useGameAnalysis';
import { evaluationForDisplayedPosition } from './useBoardView';

const before = 'start w';
const after = 'after b';
const evaluation = (scoreValue: number): EngineEvaluation => ({
  depth: 14,
  scoreType: 'cp',
  scoreValue,
  bestMove: 'e2e4',
  lines: [],
});

const review = {
  moves: [{
    fenBefore: before,
    fenAfter: after,
    evaluationBefore: evaluation(35),
    evalAfter: evaluation(-20),
  }],
} as GameAnalysisResult;

describe('evaluation follows the selected review position', () => {
  it('shows the initial position evaluation before the first move', () => {
    expect(evaluationForDisplayedPosition({
      activePly: -1,
      displayFen: before,
      currentFen: after,
      result: review,
      analysisEval: null,
      liveEval: evaluation(999),
    })?.scoreValue).toBe(35);
  });

  it('uses the selected move’s stored after-evaluation, including at the final ply', () => {
    expect(evaluationForDisplayedPosition({
      activePly: 0,
      displayFen: after,
      currentFen: after,
      result: review,
      analysisEval: null,
      liveEval: evaluation(999),
    })?.scoreValue).toBe(-20);
  });

  it('never reuses the live evaluation for a different historical FEN', () => {
    expect(evaluationForDisplayedPosition({
      activePly: 4,
      displayFen: 'old position',
      currentFen: after,
      result: null,
      analysisEval: null,
      liveEval: evaluation(999),
    })).toBeNull();
  });

  it('uses an on-demand analysis only after review data for the selected FEN', () => {
    expect(evaluationForDisplayedPosition({
      activePly: 0,
      displayFen: 'other position',
      currentFen: after,
      result: review,
      analysisEval: evaluation(80),
      liveEval: evaluation(999),
    })?.scoreValue).toBe(80);
  });
});
