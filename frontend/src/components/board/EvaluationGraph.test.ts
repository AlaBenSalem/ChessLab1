import { describe, expect, it } from 'vitest';
import { graphScore } from './EvaluationGraph';
import type { EngineEvaluation } from '../../engine/StockfishEngine';

const score = (scoreValue: number, scoreType: 'cp' | 'mate' = 'cp'): EngineEvaluation => ({
  depth: 12,
  scoreType,
  scoreValue,
  bestMove: 'e2e4',
  lines: [],
});

describe('evaluation graph score', () => {
  it('converts black-to-move evaluations to one White-advantage perspective', () => {
    const blackToMove = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1';
    expect(graphScore(score(80), blackToMove)).toBe(-0.8);
    expect(graphScore(score(-80), blackToMove)).toBe(0.8);
  });

  it('clips centipawn swings and maps mate outcomes to the graph limits', () => {
    expect(graphScore(score(20_000), 'start')).toBe(6);
    expect(graphScore(score(-3, 'mate'), 'start')).toBe(-6);
    expect(graphScore(score(4, 'mate'), 'start')).toBe(6);
  });
});
