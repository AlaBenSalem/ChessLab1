import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Firestore } from 'firebase-admin/firestore';
import type { PuzzleRecord } from '../models/puzzle.js';
import { PuzzleProgressService } from './puzzleProgressService.js';
import { PuzzleService, type PuzzleSelectionMetrics } from './puzzleService.js';

interface Filter { field: string; operator: string; value: unknown }
function record(id: string, rating: number, themes: string[] = ['fork']): PuzzleRecord {
  return {
    puzzleId: id,
    initialFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    setupMove: 'e2e4',
    solutionMoves: ['e7e5', 'g1f3'],
    rating,
    ratingDeviation: 50,
    popularity: 90,
    nbPlays: 100,
    themes,
    openingTags: [],
  };
}

function fakeDatabase(records: PuzzleRecord[], solvedIds = new Set<string>()) {
  const queryCalls: Array<{ filters: Filter[]; cursor?: string; limit: number; returned: string[] }> = [];
  const solvedLookupCalls: string[][] = [];

  const makeQuery = (filters: Filter[], cursor?: string) => ({
    where: (field: string, operator: string, value: unknown) => makeQuery([...filters, { field, operator, value }], cursor),
    orderBy: (_field: string) => makeQuery(filters, cursor),
    startAfter: (snapshot: { id: string }) => makeQuery(filters, snapshot.id),
    limit: (limit: number) => ({
      get: async () => {
        const matching = records
          .filter(puzzle => filters.every(filter => {
            if (filter.field === 'rating' && filter.operator === '>=') return puzzle.rating >= Number(filter.value);
            if (filter.field === 'rating' && filter.operator === '<=') return puzzle.rating <= Number(filter.value);
            if (filter.field === 'themes' && filter.operator === 'array-contains') return puzzle.themes.includes(String(filter.value));
            return false;
          }))
          .sort((left, right) => left.rating - right.rating || left.puzzleId.localeCompare(right.puzzleId));
        const cursorIndex = cursor ? matching.findIndex(puzzle => puzzle.puzzleId === cursor) + 1 : 0;
        const docs = matching.slice(cursorIndex, cursorIndex + limit).map(puzzle => ({
          id: puzzle.puzzleId,
          exists: true,
          data: () => puzzle as unknown as Record<string, unknown>,
        }));
        queryCalls.push({ filters, cursor, limit, returned: docs.map(doc => doc.id) });
        return { docs };
      },
    }),
  });

  const db = {
    collection: (name: string) => {
      if (name === 'puzzles') return makeQuery([]);
      if (name === 'puzzleProgress') return {
        doc: (_uid: string) => ({
          collection: (_subcollection: string) => ({
            where: (_field: unknown, operator: string, ids: string[]) => ({
              get: async () => {
                assert.equal(operator, 'in');
                solvedLookupCalls.push(ids);
                return { docs: ids.filter(id => solvedIds.has(id)).map(id => ({ id, exists: true, data: () => ({}) })) };
              },
            }),
          }),
        }),
      };
      throw new Error(`Unexpected collection ${name}`);
    },
  } as unknown as Firestore;

  return { db, queryCalls, solvedLookupCalls };
}

describe('Firestore puzzle selection read usage', () => {
  it('does not reread a daily assignment after creating it inside a transaction', async () => {
    const candidate = record('daily-candidate', 4000);
    let assignmentExists = false;
    let assignmentReads = 0;
    let candidateReads = 0;
    let puzzleReads = 0;
    const assignmentRef = { id: '2026-12-03' };
    const candidateSnapshot = { id: candidate.puzzleId, data: () => candidate as unknown as Record<string, unknown> };
    const db = {
      collection: (name: string) => {
        if (name === 'dailyPuzzles') return { doc: () => ({
          ...assignmentRef,
          get: async () => {
            assignmentReads++;
            return { exists: assignmentExists, data: () => assignmentExists ? { puzzleId: candidate.puzzleId } : undefined };
          },
        }) };
        if (name === 'puzzles') return {
          where: () => ({
            orderBy: () => ({
              limit: () => ({
                get: async () => { candidateReads++; return { empty: false, docs: [candidateSnapshot] }; },
              }),
            }),
          }),
          orderBy: () => ({ limit: () => ({ get: async () => ({ empty: true, docs: [] }) }) }),
          doc: () => ({ get: async () => { puzzleReads++; return { exists: true, data: () => candidate as unknown as Record<string, unknown> }; } }),
        };
        throw new Error(`Unexpected collection ${name}`);
      },
      runTransaction: async (callback: (transaction: { get: (ref: unknown) => Promise<{ exists: boolean; data: () => undefined }> ; create: (ref: unknown, value: { puzzleId: string }) => void }) => Promise<string>) => callback({
        get: async () => { assignmentReads++; return { exists: assignmentExists, data: () => undefined }; },
        create: (_ref, value) => { assignmentExists = true; assert.equal(value.puzzleId, candidate.puzzleId); },
      }),
    } as unknown as Firestore;

    const puzzle = await new PuzzleService(db).daily('2026-12-03');

    assert.equal(puzzle?.puzzleId, candidate.puzzleId);
    assert.equal(assignmentReads, 2); // Initial lookup and transaction's contention check.
    assert.equal(candidateReads, 1);
    assert.equal(puzzleReads, 1);
  });

  it('loads only the progress document when a rating lookup is needed for random selection', async () => {
    let documentReads = 0;
    const db = {
      collection: (name: string) => {
        assert.equal(name, 'puzzleProgress');
        return { doc: (uid: string) => ({
          get: async () => {
            assert.equal(uid, 'owner');
            documentReads++;
            return { data: () => ({ puzzleRating: 1825 }) };
          },
        }) };
      },
    } as unknown as Firestore;

    assert.equal(await new PuzzleProgressService(db).rating('owner'), 1825);
    assert.equal(documentReads, 1);
  });

  it('stops at the first page containing an unsolved puzzle', async () => {
    const records = Array.from({ length: 25 }, (_, index) => record(`puzzle-${String(index).padStart(3, '0')}`, 1700));
    const solved = new Set(records.slice(0, 19).map(item => item.puzzleId));
    const { db, queryCalls, solvedLookupCalls } = fakeDatabase(records, solved);
    const originalRandom = Math.random;
    Math.random = () => 0;
    let metrics: PuzzleSelectionMetrics | undefined;
    try {
      const result = await new PuzzleService(db).random({
        minRating: 1700,
        maxRating: 1700,
        userId: 'owner',
        onMetrics: value => { metrics = value; },
      });
      assert.equal(result?.puzzleId, records[19]!.puzzleId);
    } finally {
      Math.random = originalRandom;
    }

    assert.equal(queryCalls.length, 1);
    assert.equal(queryCalls[0]?.limit, 20);
    assert.equal(metrics?.candidateDocumentsReturned, 20);
    assert.equal(solvedLookupCalls.length, 1);
    assert.equal(solvedLookupCalls[0]?.length, 20);
    assert.equal(metrics?.solvedLookupDocuments, 19);
    assert.equal(metrics?.solvedCandidatesChecked, 20);
    assert.equal(metrics?.solvedCandidates, 19);
    assert.equal(metrics?.estimatedDocumentReads, 39);
    assert.equal(metrics?.cacheHit, false);
  });

  it('continues from the last document without repeating the previous page', async () => {
    const records = Array.from({ length: 25 }, (_, index) => record(`puzzle-${String(index).padStart(3, '0')}`, 1700));
    const solved = new Set(records.slice(0, 20).map(item => item.puzzleId));
    const { db, queryCalls } = fakeDatabase(records, solved);
    const originalRandom = Math.random;
    Math.random = () => 0;
    let metrics: PuzzleSelectionMetrics | undefined;
    try {
      const result = await new PuzzleService(db).random({
        minRating: 1700,
        maxRating: 1700,
        userId: 'owner',
        onMetrics: value => { metrics = value; },
      });
      assert.equal(result?.puzzleId, records[20]!.puzzleId);
    } finally {
      Math.random = originalRandom;
    }

    assert.equal(queryCalls.length, 2);
    assert.equal(queryCalls[1]?.cursor, records[19]!.puzzleId);
    assert.equal(new Set(queryCalls.flatMap(query => query.returned)).size, 25);
    assert.equal(metrics?.candidateDocumentsReturned, 25);
    assert.equal(metrics?.solvedLookupDocuments, 20);
    assert.equal(metrics?.solvedCandidatesChecked, 25);
    assert.equal(metrics?.estimatedDocumentReads, 46);
  });

  it('keeps rating and theme filters inside the Firestore query', async () => {
    const data = [
      record('matching-puzzle', 1500, ['fork', 'mate']),
      record('wrong-theme', 1500, ['pin']),
      record('wrong-rating', 2200, ['fork']),
    ];
    const { db, queryCalls } = fakeDatabase(data);
    const originalRandom = Math.random;
    Math.random = () => 0;
    try {
      const result = await new PuzzleService(db).random({ minRating: 1400, maxRating: 1800, theme: 'fork' });
      assert.equal(result?.puzzleId, 'matching-puzzle');
    } finally {
      Math.random = originalRandom;
    }
    assert.ok(queryCalls[0]?.filters.some(filter => filter.field === 'themes' && filter.value === 'fork'));
    assert.ok(queryCalls[0]?.filters.some(filter => filter.field === 'rating' && filter.operator === '>='));
    assert.ok(queryCalls[0]?.filters.some(filter => filter.field === 'rating' && filter.operator === '<='));
  });

  it('handles an empty candidate range and still estimates the minimum billed query read', async () => {
    const { db, queryCalls } = fakeDatabase([]);
    const originalRandom = Math.random;
    Math.random = () => 0;
    let metrics: PuzzleSelectionMetrics | undefined;
    try {
      const result = await new PuzzleService(db).random({
        minRating: 1700,
        maxRating: 1700,
        onMetrics: value => { metrics = value; },
      });
      assert.equal(result, null);
    } finally {
      Math.random = originalRandom;
    }
    assert.equal(queryCalls.length, 1);
    assert.equal(metrics?.candidateDocumentsReturned, 0);
    assert.equal(metrics?.estimatedDocumentReads, 1);
  });
});
