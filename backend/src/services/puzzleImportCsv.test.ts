import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import type { PuzzleImportCheckpoint } from './puzzleImportCheckpoint.js';
import { readPuzzleCheckpoint, savePuzzleCheckpoint } from './puzzleImportCheckpoint.js';
import { scanPuzzleCsv } from './puzzleImportCsv.js';
import type { ImportSamplerState } from './puzzleImportSelection.js';

const directories: string[] = [];
const freshState = (): ImportSamplerState => ({
  rowsScanned: 0,
  validRecords: 0,
  duplicateIds: 0,
  skipped: 0,
  errors: 0,
  bucketCounts: {},
  buckets: {},
  bucketIds: {},
});
const checkpoint = (): PuzzleImportCheckpoint => ({
  version: 3,
  sourceFingerprint: 'representative-fixture',
  state: freshState(),
  scanComplete: false,
  selected: [],
  importOffset: 0,
  sourceByteOffset: 0,
});

function csvRow(id: number) {
  const puzzleId = id === 8 ? 'puz0001' : `puz${String(id).padStart(4, '0')}`;
  return `${puzzleId},"rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",e2e4 e7e5 g1f3,1200,50,90,10,fork,,,`;
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map(path => rm(path, { recursive: true, force: true })));
});

describe('streaming puzzle CSV checkpoints', () => {
  it('resumes from the exact CSV byte boundary and ignores duplicate puzzle IDs', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'chesslab-csv-'));
    directories.push(directory);
    const file = join(directory, 'puzzles.csv');
    const text = `PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags,DailyDate\n${Array.from({ length: 8 }, (_, index) => csvRow(index + 1)).join('\n')}\n`;
    await writeFile(file, text, 'utf8');

    const interrupted = checkpoint();
    assert.equal(await scanPuzzleCsv(file, interrupted, { maxNewRows: 3 }), false);
    assert.equal(interrupted.state.rowsScanned, 3);
    assert.ok((interrupted.sourceByteOffset ?? 0) > 0);
    const path = join(directory, 'checkpoint.json');
    await savePuzzleCheckpoint(path, interrupted);
    const resumed = await readPuzzleCheckpoint(path);
    assert.equal(await scanPuzzleCsv(file, resumed), true);

    const complete = checkpoint();
    assert.equal(await scanPuzzleCsv(file, complete), true);
    assert.deepEqual(resumed.state, complete.state);
    assert.equal(resumed.sourceByteOffset, complete.sourceByteOffset);
    assert.equal(resumed.state.rowsScanned, 8);
    assert.equal(resumed.state.validRecords, 7);
    assert.equal(resumed.state.duplicateIds, 1);
    assert.equal(resumed.state.errors, 0);
  });

  it('migrates an older row-count-only checkpoint by finding its byte boundary', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'chesslab-csv-'));
    directories.push(directory);
    const file = join(directory, 'puzzles.csv');
    const text = `PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags,DailyDate\n${Array.from({ length: 6 }, (_, index) => csvRow(index + 1)).join('\n')}\n`;
    await writeFile(file, text, 'utf8');

    const oldCheckpoint = checkpoint();
    await scanPuzzleCsv(file, oldCheckpoint, { maxNewRows: 2 });
    const migrated = { ...oldCheckpoint, sourceByteOffset: undefined, columns: undefined };
    assert.equal(await scanPuzzleCsv(file, migrated), true);
    assert.equal(migrated.state.rowsScanned, 6);
    assert.equal(migrated.state.validRecords, 6);
    assert.ok((migrated.sourceByteOffset ?? 0) > 0);
    assert.deepEqual(migrated.columns, ['PuzzleId', 'FEN', 'Moves', 'Rating', 'RatingDeviation', 'Popularity', 'NbPlays', 'Themes', 'GameUrl', 'OpeningTags', 'DailyDate']);
  });
});
