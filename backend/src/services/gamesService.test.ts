import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GameInputError, parseCreateGameInput, type CreateGameInput, type GamePage, type StoredGame } from '../models/game.js';
import { GamesService, type GamesRepository } from './gamesService.js';

const requestBody = {
  clientGameId: 'session_0123456789abcdef',
  whitePlayer: 'Alice',
  blackPlayer: 'Stockfish',
  userColor: 'white',
  gameMode: 'computer',
  result: 'win',
  termination: 'checkmate',
  pgn: '[Result "1-0"]\n\n1. e4 e5 1-0',
  opening: { name: 'King\'s Pawn Game', eco: 'C20' },
  duration: 85,
};

class MemoryGamesRepository implements GamesRepository {
  readonly saved = new Map<string, StoredGame>();
  saveCalls = 0;

  async save(userId: string, input: CreateGameInput): Promise<StoredGame> {
    this.saveCalls += 1;
    const key = `${userId}:${input.clientGameId}`;
    const existing = this.saved.get(key);
    if (existing) return existing;
    const game: StoredGame = {
      ...input,
      id: input.clientGameId,
      userId,
      playedAt: new Date(0).toISOString(),
    };
    this.saved.set(key, game);
    return game;
  }

  async list(userId: string): Promise<GamePage> {
    return { games: [...this.saved.values()].filter((game) => game.userId === userId), nextCursor: null };
  }

  async get(userId: string, gameId: string): Promise<StoredGame | null> {
    return [...this.saved.values()].find((game) => game.id === gameId && game.userId === userId) ?? null;
  }

  async delete(userId: string, gameId: string): Promise<boolean> {
    const match = [...this.saved.entries()].find(([, game]) => game.id === gameId && game.userId === userId);
    return match ? this.saved.delete(match[0]) : false;
  }
  async ratings() { return { computer: { rating: 1200 } }; }
  async ratingHistory() { return { entries: [], nextCursor: null }; }
}

describe('game persistence validation and ownership', () => {
  it('accepts a completed game and rejects unfinished or malformed records', () => {
    assert.equal(parseCreateGameInput(requestBody).result, 'win');
    assert.throws(
      () => parseCreateGameInput({ ...requestBody, result: 'unfinished', pgn: '[Result "*"]\n\n*' }),
      GameInputError,
    );
    assert.throws(() => parseCreateGameInput({ ...requestBody, duration: -1 }), GameInputError);
    assert.throws(() => parseCreateGameInput({ ...requestBody, userId: 'attacker-uid' }), GameInputError);
    assert.throws(() => parseCreateGameInput({ ...requestBody, result: 'loss' }), GameInputError);
    assert.throws(() => parseCreateGameInput({ ...requestBody, rated: true, opponentProfileId: 'custom-elo' }), GameInputError);
    assert.throws(() => parseCreateGameInput({ ...requestBody, gameMode: 'local', rated: true, opponentProfileId: 'medium' }), GameInputError);
    assert.equal(parseCreateGameInput({ ...requestBody, rated: true, opponentProfileId: 'medium' }).rated, true);
  });

  it('uses the authenticated owner for reads and deletes', async () => {
    const repository = new MemoryGamesRepository();
    const service = new GamesService(repository);
    const input = parseCreateGameInput(requestBody);
    const game = await service.save('owner-uid', input);

    assert.equal((await service.get('owner-uid', game.id))?.id, game.id);
    assert.equal(await service.get('other-uid', game.id), null);
    assert.equal(await service.delete('other-uid', game.id), false);
    assert.equal((await service.list('other-uid', 20)).games.length, 0);
    assert.equal(await service.delete('owner-uid', game.id), true);
  });

  it('returns the existing game for a repeated save with the same session ID', async () => {
    const repository = new MemoryGamesRepository();
    const service = new GamesService(repository);
    const input = parseCreateGameInput(requestBody);

    const first = await service.save('owner-uid', input);
    const duplicate = await service.save('owner-uid', input);

    assert.equal(first.id, duplicate.id);
    assert.equal(repository.saved.size, 1);
    assert.equal(repository.saveCalls, 2);
  });
});
