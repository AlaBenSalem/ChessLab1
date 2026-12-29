import { createHash } from 'node:crypto';
import type { PuzzleRecord } from '../models/puzzle.js';

export const PUZZLE_IMPORT_TARGET = 20_000;
export const PUZZLE_THEMES = ['fork','pin','skewer','hangingPiece','discoveredAttack','doubleCheck','sacrifice','deflection','attraction','backRankMate','mateIn1','mateIn2','mateIn3','promotion','endgame','other'] as const;
export const RATING_BANDS = [[0,1199],[1200,1599],[1600,1999],[2000,4000]] as const;
export interface Candidate { puzzle: PuzzleRecord; }
export interface ImportSamplerState { rowsScanned: number; validRecords: number; duplicateIds: number; skipped: number; errors: number; errorSamples?: Array<{ row: number; message: string }>; bucketCounts: Record<string, number>; buckets: Record<string, Candidate[]>; bucketIds: Record<string, Record<string, true>>; }

export function puzzleBucket(puzzle: PuzzleRecord): string {
  const band = RATING_BANDS.findIndex(([min,max]) => puzzle.rating >= min && puzzle.rating <= max);
  const theme = PUZZLE_THEMES.find((candidate) => puzzle.themes.includes(candidate) && candidate !== 'other') ?? 'other';
  return `${Math.max(0,band)}:${theme}`;
}

function deterministicIndex(id: string, seen: number): number {
  const bytes = createHash('sha256').update(id).digest();
  return Number(bytes.readUInt32BE(0)) % seen;
}

export function addPuzzleToSampler(state: ImportSamplerState, puzzle: PuzzleRecord): boolean {
  const key = puzzleBucket(puzzle);
  const group = state.buckets[key] ?? (state.buckets[key] = []);
  const ids = state.bucketIds[key] ?? (state.bucketIds[key] = {});
  if (ids[puzzle.puzzleId]) { state.duplicateIds++; return false; }
  const count = (state.bucketCounts[key] ?? 0) + 1;
  state.bucketCounts[key] = count;
  const capacity = Math.ceil(PUZZLE_IMPORT_TARGET / (RATING_BANDS.length * PUZZLE_THEMES.length)) * 5;
  if (group.length < capacity) { group.push({ puzzle }); ids[puzzle.puzzleId] = true; }
  else {
    const index = deterministicIndex(puzzle.puzzleId, count);
    if (index < capacity) {
      delete ids[group[index]!.puzzle.puzzleId];
      group[index] = { puzzle };
      ids[puzzle.puzzleId] = true;
    }
  }
  return true;
}

export function selectBalancedPuzzles(state: ImportSamplerState): PuzzleRecord[] {
  const keys = Array.from({ length: RATING_BANDS.length }, (_, band) => PUZZLE_THEMES.map((theme) => `${band}:${theme}`)).flat();
  const totalQuota = Math.floor(PUZZLE_IMPORT_TARGET / keys.length);
  let remainder = PUZZLE_IMPORT_TARGET - totalQuota * keys.length;
  const chosen: PuzzleRecord[] = [];
  const selectedIds = new Set<string>();
  const cursors = new Map<string, number>();
  const quotas = new Map(keys.map((key) => [key, totalQuota + (remainder-- > 0 ? 1 : 0)]));
  for (const key of keys) {
    const candidates = state.buckets[key] ?? [];
    const take = Math.min(quotas.get(key)!, candidates.length);
    for (const candidate of candidates.slice(0, take)) {
      if (!selectedIds.has(candidate.puzzle.puzzleId)) {
        chosen.push(candidate.puzzle); selectedIds.add(candidate.puzzle.puzzleId);
      }
    }
    cursors.set(key, take);
  }
  // Redistribute empty or sparse bucket quotas across their deterministic spare reservoirs.
  while (chosen.length < PUZZLE_IMPORT_TARGET) {
    let added = false;
    for (const key of keys) {
      const group = state.buckets[key] ?? [];
      const index = cursors.get(key) ?? 0;
      cursors.set(key, index + 1);
      const puzzle = group[index]?.puzzle;
      if (puzzle && !selectedIds.has(puzzle.puzzleId)) { chosen.push(puzzle); selectedIds.add(puzzle.puzzleId); added = true; if (chosen.length === PUZZLE_IMPORT_TARGET) break; }
    }
    if (!added) break;
  }
  if (chosen.length !== PUZZLE_IMPORT_TARGET) throw new Error(`Balanced selection found ${chosen.length}/${PUZZLE_IMPORT_TARGET} unique puzzles.`);
  return chosen;
}

export function distributionReport(puzzles: PuzzleRecord[]) {
  const ratings: Record<string, number> = {};
  const themes: Record<string, number> = {};
  for (const puzzle of puzzles) {
    const band = RATING_BANDS.findIndex(([min,max]) => puzzle.rating >= min && puzzle.rating <= max);
    const key = `${RATING_BANDS[Math.max(0,band)]![0]}-${RATING_BANDS[Math.max(0,band)]![1]}`;
    ratings[key] = (ratings[key] ?? 0) + 1;
    const theme = PUZZLE_THEMES.find((candidate) => puzzle.themes.includes(candidate) && candidate !== 'other') ?? 'other';
    themes[theme] = (themes[theme] ?? 0) + 1;
  }
  return { ratings, themes };
}
