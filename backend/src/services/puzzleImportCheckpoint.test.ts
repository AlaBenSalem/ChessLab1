import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import type { PuzzleRecord } from '../models/puzzle.js';
import { assertPuzzleCheckpointSource, readPuzzleCheckpoint, savePuzzleCheckpoint } from './puzzleImportCheckpoint.js';
import { addPuzzleToSampler, type ImportSamplerState } from './puzzleImportSelection.js';

const directories: string[] = [];
const state = (): ImportSamplerState => ({ rowsScanned: 0, validRecords: 0, duplicateIds: 0, skipped: 0, errors: 0, bucketCounts: {}, buckets: {}, bucketIds: {} });
const puzzle = (id: number): PuzzleRecord => ({ puzzleId: `checkpoint${id}`, initialFen: 'fen', fen: 'fen', setupMove: 'e2e4', solutionMoves: ['d2d4'], rating: 1000, ratingDeviation: 50, popularity: 50, nbPlays: 5, themes: ['fork'], openingTags: [] });
afterEach(async () => { await Promise.all(directories.splice(0).map(path => rm(path, { recursive: true, force: true }))); });

describe('durable puzzle-import checkpoint', () => {
  it('recovers a real atomic checkpoint and continues the same deterministic sample after interruption', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'chesslab-import-')); directories.push(directory);
    const path = join(directory, 'checkpoint.json'), uninterrupted = state(), partial = state();
    const puzzles = Array.from({ length: 900 }, (_, id) => puzzle(id));
    for (const item of puzzles) { addPuzzleToSampler(uninterrupted, item); uninterrupted.rowsScanned++; }
    for (const item of puzzles.slice(0, 430)) { addPuzzleToSampler(partial, item); partial.rowsScanned++; }
    const checkpoint = { version: 3 as const, sourceFingerprint: 'fixture-sha256', state: partial, scanComplete: false, selected: [], importOffset: 0 };
    await savePuzzleCheckpoint(path, checkpoint);
    const recovered = await readPuzzleCheckpoint(path);
    for (const item of puzzles.slice(recovered.state.rowsScanned)) { addPuzzleToSampler(recovered.state, item); recovered.state.rowsScanned++; }
    assert.deepEqual(recovered.state, uninterrupted);
    assert.equal(recovered.sourceFingerprint, 'fixture-sha256');
  });

  it('leaves the previous checkpoint intact when serialization cannot complete', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'chesslab-import-')); directories.push(directory);
    const path = join(directory, 'checkpoint.json');
    const initial = { version: 3 as const, sourceFingerprint: 'source-a', state: state(), scanComplete: false, selected: [], importOffset: 0 };
    await savePuzzleCheckpoint(path, initial);
    const invalid = { ...initial } as { version: 3; sourceFingerprint: string; state: ImportSamplerState; scanComplete: boolean; selected: PuzzleRecord[]; importOffset: number; self?: unknown };
    invalid.self = invalid;
    await assert.rejects(savePuzzleCheckpoint(path, invalid));
    assert.equal((await readPuzzleCheckpoint(path)).sourceFingerprint, 'source-a');
  });

  it('rejects a checkpoint when the source fingerprint changes', () => {
    const checkpoint = { version: 3 as const, sourceFingerprint: 'source-a', state: state(), scanComplete: false, selected: [], importOffset: 0 };
    assert.doesNotThrow(() => assertPuzzleCheckpointSource(checkpoint, 'source-a'));
    assert.throws(() => assertPuzzleCheckpointSource(checkpoint, 'source-b'), /fingerprint mismatch/);
  });
});
