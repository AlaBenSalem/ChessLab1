import { open, readFile, rename } from 'node:fs/promises';
import type { ImportSamplerState } from './puzzleImportSelection.js';
import type { PuzzleRecord } from '../models/puzzle.js';

export interface PuzzleImportCheckpoint {
  version: 3;
  sourceFingerprint: string;
  state: ImportSamplerState;
  scanComplete: boolean;
  selected: PuzzleRecord[];
  importOffset: number;
  /** Byte position after the last committed CSV record. Missing only on older checkpoints. */
  sourceByteOffset?: number;
  /** Header names required when resuming from a byte offset after the first row. */
  columns?: string[];
  /** Number of document writes in Firestore batches that returned an error. */
  failedWrites?: number;
}

export function assertPuzzleCheckpointSource(checkpoint: PuzzleImportCheckpoint, fingerprint: string): void {
  if (checkpoint.version !== 3 || checkpoint.sourceFingerprint !== fingerprint) {
    throw new Error('Checkpoint format or source fingerprint mismatch; use --reset to start a fresh sample.');
  }
}

export async function savePuzzleCheckpoint(path: string, checkpoint: PuzzleImportCheckpoint) {
  const temporary = `${path}.tmp`;
  const file = await open(temporary, 'w');
  try { await file.writeFile(JSON.stringify(checkpoint)); await file.sync(); }
  finally { await file.close(); }
  await rename(temporary, path);
}

export async function readPuzzleCheckpoint(path: string): Promise<PuzzleImportCheckpoint> {
  return JSON.parse(await readFile(path, 'utf8')) as PuzzleImportCheckpoint;
}
