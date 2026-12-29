import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { calculateElo } from './eloRating.js';

describe('Elo calculation', () => {
  it('scores equal-rated wins, losses, and draws with the provisional K factor', () => {
    assert.deepEqual(calculateElo(1200, 1200, 'win', 0), { ratingBefore: 1200, ratingAfter: 1220, ratingChange: 20, opponentRating: 1200, kFactor: 40, provisional: true });
    assert.equal(calculateElo(1200, 1200, 'loss', 0).ratingAfter, 1180);
    assert.equal(calculateElo(1200, 1200, 'draw', 0).ratingAfter, 1200);
  });

  it('uses established K after 20 games and rounds to an integer', () => {
    assert.equal(calculateElo(1200, 1200, 'win', 20).ratingAfter, 1210);
    assert.equal(calculateElo(1200, 1200, 'win', 20).provisional, false);
  });

  it('rewards beating a stronger opponent more and rejects invalid values', () => {
    assert.ok(calculateElo(1200, 1600, 'win', 0).ratingChange > 20);
    assert.ok(calculateElo(1200, 800, 'loss', 0).ratingChange < -20);
    assert.throws(() => calculateElo(Number.NaN, 1200, 'win', 0), RangeError);
  });
});
