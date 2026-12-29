import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchDailyPuzzle, fetchPuzzle, fetchPuzzleHistory, fetchPuzzleProgress } from './puzzlesApi';

afterEach(() => vi.unstubAllGlobals());

describe('puzzle loading errors', () => {
  it('explains when the puzzle inventory has no match', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 404 })));
    await expect(fetchPuzzle()).rejects.toThrow(/Puzzle data may not have been imported into Firebase yet/);
  });

  it('explains when the daily puzzle inventory is empty', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 404 })));
    await expect(fetchDailyPuzzle()).rejects.toThrow(/No daily puzzle is available/);
  });

  it('explains that the backend responded but could not serve a puzzle', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 503 })));
    await expect(fetchPuzzle()).rejects.toThrow(/backend responded, but Firestore could not provide a puzzle/);
  });

  it('shows a recoverable message when Firestore reports quota exhaustion', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: { code: 'rate_limited', message: 'Puzzle storage is temporarily rate-limited.' },
    }), { status: 503, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchPuzzle()).rejects.toThrow(/temporarily rate-limited/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('explains network failures without leaking browser or backend details', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('socket detail')));
    await expect(fetchPuzzle()).rejects.toThrow(/Could not reach the ChessLab backend/);
    await expect(fetchDailyPuzzle()).rejects.toThrow(/Could not reach the ChessLab backend/);
  });

  it('preserves the easy difficulty rating range', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ puzzle: { puzzleId: 'easy-one' } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fetchMock);
    await fetchPuzzle(undefined, 'easy');
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/puzzles/random?rating=0-1400'), undefined);
  });

  it('shares concurrent identical progress reads without persistent user-data caching', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
      return new Response(JSON.stringify({ progress: { puzzleRating: 1500 } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = { uid: 'user-a', getIdToken: vi.fn().mockResolvedValue('token-a') } as never;

    const [first, second] = await Promise.all([
      fetchPuzzleProgress(user),
      fetchPuzzleProgress(user),
    ]);

    expect(first).toEqual(second);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('shares concurrent identical puzzle selections for the same user and difficulty', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify({
      puzzle: { puzzleId: 'same-in-flight-puzzle' },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    const user = { uid: 'user-a', getIdToken: vi.fn().mockResolvedValue('token-a') } as never;

    const [first, second] = await Promise.all([
      fetchPuzzle(user, 'medium'),
      fetchPuzzle(user, 'medium'),
    ]);

    expect(first.puzzleId).toBe(second.puzzleId);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toContain('?rating=1400-2000');
  });

  it('does not share progress requests between different users', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ progress: {} }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fetchMock);
    const firstUser = { uid: 'user-a', getIdToken: vi.fn().mockResolvedValue('token-a') } as never;
    const secondUser = { uid: 'user-b', getIdToken: vi.fn().mockResolvedValue('token-b') } as never;

    await Promise.all([fetchPuzzleHistory(firstUser), fetchPuzzleHistory(secondUser)]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
