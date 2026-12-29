import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { PuzzleRecord } from '../models/puzzle.js';
import { addPuzzleToSampler, distributionReport, puzzleBucket, PUZZLE_THEMES, RATING_BANDS, selectBalancedPuzzles, type ImportSamplerState } from './puzzleImportSelection.js';

const fresh = (): ImportSamplerState => ({ rowsScanned: 0, validRecords: 0, duplicateIds: 0, skipped: 0, errors: 0, bucketCounts: {}, buckets: {}, bucketIds: {} });
function record(id: number, band: number, theme: string): PuzzleRecord {
  const [min,max] = RATING_BANDS[band]!;
  return { puzzleId: `puz${id.toString().padStart(8,'0')}`, initialFen: 'fen', fen: 'fen', setupMove: 'e2e4', solutionMoves: ['d2d4'], rating: Math.floor((min+max)/2), ratingDeviation: 50, popularity: 50, nbPlays: 1, themes: [theme], openingTags: [] };
}

describe('puzzle import sampling', () => {
  it('uses independent per-bucket counts and keeps selection balanced by rating and theme', () => {
    const state = fresh(); let id=0;
    for (let band=0; band<RATING_BANDS.length; band++) for (const theme of PUZZLE_THEMES) for (let i=0;i<320;i++) addPuzzleToSampler(state,record(id++,band,theme));
    const selected=selectBalancedPuzzles(state), report=distributionReport(selected);
    assert.equal(selected.length,20_000);
    assert.equal(new Set(selected.map(p=>p.puzzleId)).size,20_000);
    assert.ok(Math.max(...Object.values(report.ratings))-Math.min(...Object.values(report.ratings)) < 100);
    assert.ok(Math.max(...Object.values(report.themes))-Math.min(...Object.values(report.themes)) < 100);
  });
  it('recovers sampler state from a checkpoint and ignores duplicate puzzle IDs', () => {
    const uninterrupted=fresh(), resumed=fresh();
    const source=Array.from({length:1500},(_,i)=>record(i,Math.floor(i%4),PUZZLE_THEMES[i%PUZZLE_THEMES.length]!));
    for(const p of source.slice(0,700)) addPuzzleToSampler(uninterrupted,p);
    Object.assign(resumed,JSON.parse(JSON.stringify(uninterrupted)));
    for(const p of source.slice(700)) { addPuzzleToSampler(uninterrupted,p); addPuzzleToSampler(resumed,p); }
    addPuzzleToSampler(resumed,source[0]!);
    for (const [bucket,count] of Object.entries(uninterrupted.bucketCounts)) assert.equal(resumed.bucketCounts[bucket],count);
    assert.equal(Object.values(resumed.buckets).flat().filter(c=>c.puzzle.puzzleId===source[0]!.puzzleId).length,1);
    for(const [bucket,candidates] of Object.entries(resumed.buckets)) assert.equal(new Set(candidates.map(c=>c.puzzle.puzzleId)).size,candidates.length,`duplicate in ${bucket}`);
  });
  it('samples each active bucket independently and deterministically after its reservoir fills', () => {
    const first=fresh(), second=fresh();
    for(let i=0;i<4000;i++) {
      const puzzle=record(i,0,'fork');
      addPuzzleToSampler(first,puzzle); addPuzzleToSampler(second,puzzle);
      if(i%2===0) { const other=record(10000+i,3,'pin'); addPuzzleToSampler(first,other); addPuzzleToSampler(second,other); }
    }
    assert.equal(first.bucketCounts['0:fork'],4000);
    assert.equal(first.bucketCounts['3:pin'],2000);
    assert.deepEqual(first.buckets['0:fork']!.map(c=>c.puzzle.puzzleId),second.buckets['0:fork']!.map(c=>c.puzzle.puzzleId));
    assert.equal(new Set(first.buckets['0:fork']!.map(c=>c.puzzle.puzzleId)).size,first.buckets['0:fork']!.length);
  });
  it('redistributes sparse bucket quotas while retaining exactly 20,000 unique puzzles', () => {
    const state=fresh(); let id=0;
    for(let band=0;band<RATING_BANDS.length;band++) for(const theme of PUZZLE_THEMES) {
      if(band===0&&theme==='mateIn3') continue;
      const amount=theme==='endgame'?900:320;
      for(let i=0;i<amount;i++) addPuzzleToSampler(state,record(id++,band,theme));
    }
    const selected=selectBalancedPuzzles(state);
    assert.equal(selected.length,20_000);
    assert.equal(new Set(selected.map(p=>p.puzzleId)).size,20_000);
  });
});
