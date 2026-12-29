import 'dotenv/config';
import { createReadStream } from 'node:fs';
import { readFile, stat, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { FieldPath } from 'firebase-admin/firestore';
import { getFirebaseServices } from '../config/firebase.js';
import { parsePuzzleCsvRow, type PuzzleRecord } from '../models/puzzle.js';
import { distributionReport, PUZZLE_IMPORT_TARGET, selectBalancedPuzzles, type ImportSamplerState } from '../services/puzzleImportSelection.js';
import { assertPuzzleCheckpointSource, readPuzzleCheckpoint, savePuzzleCheckpoint, type PuzzleImportCheckpoint } from '../services/puzzleImportCheckpoint.js';
import { scanPuzzleCsv } from '../services/puzzleImportCsv.js';

type Checkpoint = PuzzleImportCheckpoint;
const arg = (name: string) => process.argv.find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3);
const file = resolve(arg('file') ?? 'dataset/lichess_db_puzzle.csv');
const checkpointPath = resolve(arg('checkpoint') ?? 'dataset/.puzzle-import-checkpoint.json');
const dryRun = process.argv.includes('--dry-run');
const verify = process.argv.includes('--verify');
// Keep production commits comfortably below Firestore's 500-write ceiling;
// smaller batches also reduce the impact of transient RPC deadlines.
const batchSize = 20;
const emptyState = (): ImportSamplerState => ({ rowsScanned: 0, validRecords: 0, duplicateIds: 0, skipped: 0, errors: 0, bucketCounts: {}, buckets: {}, bucketIds: {} });

async function sourceFingerprint(path: string) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

async function main() {
  if (process.argv.includes('--reset')) {
    await unlink(checkpointPath).catch(() => undefined);
    await unlink(`${checkpointPath}.tmp`).catch(() => undefined);
    console.info('Local import checkpoint cleared; no Firestore documents were changed.');
    if (process.argv.includes('--reset-only')) return;
  }
  if (verify) {
    const firebase = getFirebaseServices();
    if (!firebase) throw new Error('Firebase is not configured.');
    const puzzles: PuzzleRecord[] = [];
    const puzzleDocuments: Array<{ id: string; puzzle: PuzzleRecord }> = [];
    const collection = firebase.firestore.collection('puzzles');
    let cursor;
    for (;;) {
      let query = collection.orderBy(FieldPath.documentId()).limit(500);
      if (cursor) query = query.startAfter(cursor);
      const page = await query.get();
      for (const doc of page.docs) {
        const puzzle = doc.data() as PuzzleRecord;
        puzzles.push(puzzle);
        puzzleDocuments.push({ id: doc.id, puzzle });
      }
      if (page.docs.length < 500) break;
      cursor = page.docs.at(-1);
    }
    const report = distributionReport(puzzles);
    const invalidDocuments = puzzleDocuments.filter(({ id, puzzle }) => {
      try {
        const reparsed = parsePuzzleCsvRow({
          PuzzleId: puzzle.puzzleId,
          FEN: puzzle.initialFen,
          Moves: [puzzle.setupMove, ...puzzle.solutionMoves].join(' '),
          Rating: String(puzzle.rating),
          RatingDeviation: String(puzzle.ratingDeviation),
          Popularity: String(puzzle.popularity),
          NbPlays: String(puzzle.nbPlays),
          Themes: puzzle.themes.join(' '),
          OpeningTags: puzzle.openingTags.join(' '),
          GameUrl: puzzle.gameUrl ?? '',
        });
        return id !== puzzle.puzzleId || reparsed.fen !== puzzle.fen;
      } catch { return true; }
    });
    console.info(JSON.stringify({ count: puzzles.length, expected: PUZZLE_IMPORT_TARGET, invalidDocuments: invalidDocuments.length, valid: puzzles.length === PUZZLE_IMPORT_TARGET && invalidDocuments.length === 0, ...report }, null, 2));
    if (puzzles.length !== PUZZLE_IMPORT_TARGET || invalidDocuments.length) process.exitCode = 1;
    return;
  }
  const [sourceStat, fingerprint] = await Promise.all([stat(file), sourceFingerprint(file)]);
  let checkpoint: Checkpoint;
  try {
    checkpoint = await readPuzzleCheckpoint(checkpointPath);
    assertPuzzleCheckpointSource(checkpoint, fingerprint);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    checkpoint = { version: 3, sourceFingerprint: fingerprint, state: emptyState(), scanComplete: false, selected: [], importOffset: 0, sourceByteOffset: 0 };
  }

  if (!checkpoint.scanComplete) {
    await scanPuzzleCsv(file, checkpoint, { onCheckpoint: async () => {
      await savePuzzleCheckpoint(checkpointPath, checkpoint);
      console.info(`Scanned ${checkpoint.state.rowsScanned.toLocaleString()} rows; invalid ${checkpoint.state.errors.toLocaleString()}.`);
    } });
    checkpoint.selected = selectBalancedPuzzles(checkpoint.state);
    checkpoint.scanComplete = true;
    await savePuzzleCheckpoint(checkpointPath, checkpoint);
  }
  const report = distributionReport(checkpoint.selected);
  const reportBase = {
    dryRun,
    sourceBytes: sourceStat.size,
    sourceFingerprint: fingerprint,
    scannedRows: checkpoint.state.rowsScanned,
    validRecords: checkpoint.state.validRecords,
    invalidRecords: checkpoint.state.errors,
    invalidSamples: checkpoint.state.errorSamples ?? [],
    detectedDuplicateIds: checkpoint.state.duplicateIds,
    selected: checkpoint.selected.length,
    imported: checkpoint.importOffset,
    failedWrites: checkpoint.failedWrites ?? 0,
    checkpointStatus: checkpoint.scanComplete ? 'scan_complete' : 'scan_incomplete',
    checkpoint: checkpointPath,
    ...report,
  };
  if (dryRun) {
    console.info(JSON.stringify({ ...reportBase, checkpointStatus: 'dry_run_complete' }, null, 2));
    return;
  }
  const firebase = getFirebaseServices();
  if (!firebase) throw new Error('Firebase is not configured.');
  while (checkpoint.importOffset < checkpoint.selected.length) {
    const chunk = checkpoint.selected.slice(checkpoint.importOffset, checkpoint.importOffset + batchSize);
    const batch = firebase.firestore.batch();
    for (const puzzle of chunk) batch.set(firebase.firestore.collection('puzzles').doc(puzzle.puzzleId), puzzle, { merge: true });
    try { await batch.commit(); }
    catch (error) {
      checkpoint.failedWrites = (checkpoint.failedWrites ?? 0) + chunk.length;
      await savePuzzleCheckpoint(checkpointPath, checkpoint);
      console.error(`Batch at offset ${checkpoint.importOffset} failed; ${chunk.length} writes recorded for retry and checkpoint retained.`);
      throw error;
    }
    checkpoint.importOffset += chunk.length;
    await savePuzzleCheckpoint(checkpointPath, checkpoint);
    console.info(`Committed ${checkpoint.importOffset}/${checkpoint.selected.length}; safe to resume.`);
  }
  console.info(JSON.stringify({ ...reportBase, imported: checkpoint.importOffset, failedWrites: checkpoint.failedWrites ?? 0, checkpointStatus: 'import_complete' }, null, 2));
}

main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : 'Puzzle import failed.'); process.exitCode = 1; });
