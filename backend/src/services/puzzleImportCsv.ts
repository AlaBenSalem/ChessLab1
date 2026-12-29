import { createReadStream } from 'node:fs';
import { once } from 'node:events';
import { Chess } from 'chess.js';
import { parse } from 'csv-parse';
import { parsePuzzleCsvRow } from '../models/puzzle.js';
import { addPuzzleToSampler } from './puzzleImportSelection.js';
import type { PuzzleImportCheckpoint } from './puzzleImportCheckpoint.js';

interface ParsedCsvRecord {
  record: Record<string, string>;
  info: { bytes_records: number };
}

/**
 * Scan a Lichess CSV into a checkpointed sample. Resume seeks to the last
 * emitted record boundary instead of reparsing every row before that point.
 * maxNewRows is used by interruption tests and is omitted by the importer.
 */
export async function scanPuzzleCsv(
  file: string,
  checkpoint: PuzzleImportCheckpoint,
  options: { maxNewRows?: number; checkpointEveryRows?: number; onCheckpoint?: () => Promise<void> } = {},
): Promise<boolean> {
  const hasByteOffset = typeof checkpoint.sourceByteOffset === 'number';
  const streamOffset = hasByteOffset ? checkpoint.sourceByteOffset! : 0;
  const checkpointEveryRows = options.checkpointEveryRows ?? 100_000;
  const source = createReadStream(file, streamOffset > 0 ? { start: streamOffset } : {});
  const parser = source.pipe(parse({
    columns: checkpoint.columns ?? true,
    skip_empty_lines: true,
    bom: streamOffset === 0,
    info: true,
  }));
  let parsedFromStart = 0;
  let scannedThisRun = 0;
  const validator = new Chess();

  try {
    for await (const value of parser) {
      const { record, info } = value as ParsedCsvRecord;
      parsedFromStart++;
      checkpoint.columns ??= Object.keys(record);

      // Upgrade checkpoints written before byte offsets were recorded.
      if (!hasByteOffset && checkpoint.state.rowsScanned > 0 && parsedFromStart <= checkpoint.state.rowsScanned) {
        checkpoint.sourceByteOffset = info.bytes_records;
        continue;
      }

      checkpoint.state.rowsScanned++;
      checkpoint.sourceByteOffset = streamOffset + info.bytes_records;
      try {
        if (addPuzzleToSampler(checkpoint.state, parsePuzzleCsvRow(record, validator))) {
          checkpoint.state.validRecords++;
        }
      } catch (error) {
        checkpoint.state.skipped++;
        checkpoint.state.errors++;
        if ((checkpoint.state.errorSamples?.length ?? 0) < 20) {
          (checkpoint.state.errorSamples ??= []).push({
            row: checkpoint.state.rowsScanned,
            message: error instanceof Error ? error.message : 'Invalid puzzle row.',
          });
        }
      }
      scannedThisRun++;

      if (options.onCheckpoint && checkpointEveryRows > 0 && checkpoint.state.rowsScanned % checkpointEveryRows === 0) {
        await options.onCheckpoint();
      }
      if (options.maxNewRows !== undefined && scannedThisRun >= options.maxNewRows) return false;
    }
  } finally {
    parser.destroy();
    source.destroy();
    if (!source.closed) await once(source, 'close').catch(() => undefined);
  }
  return true;
}
