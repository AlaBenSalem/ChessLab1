import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { dailyPuzzleRatingAnchor } from './puzzleService.js';

describe('daily puzzle selection key', () => {
  it('derives the same bounded selection anchor for every request on the same UTC date', () => {
    const first = dailyPuzzleRatingAnchor('2026-12-02');
    assert.equal(dailyPuzzleRatingAnchor('2026-12-02'), first);
    assert.ok(first >= 0 && first <= 4000);
    assert.notEqual(dailyPuzzleRatingAnchor('2026-12-03'), first);
  });
  it('rejects non-UTC-date keys', () => {
    assert.throws(() => dailyPuzzleRatingAnchor('12/02/2026'));
  });
});
