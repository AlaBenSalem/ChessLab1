import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseCreateRoom, ratingCategory, validRoomId } from './multiplayer.validation.js';
import { MultiplayerError } from './multiplayer.types.js';

describe('multiplayer room validation', () => {
  it('accepts supported casual and rated settings and maps clock categories', () => {
    assert.deepEqual(parseCreateRoom({ matchType: 'casual', initialTime: null, increment: 0, hostColor: 'black' }), {
      matchType: 'casual', initialTime: null, increment: 0, hostColor: 'black',
    });
    assert.equal(parseCreateRoom({ matchType: 'rated', initialTime: 300, increment: 3, hostColor: 'white' }).matchType, 'rated');
    assert.equal(ratingCategory(60), 'bullet');
    assert.equal(ratingCategory(300), 'blitz');
    assert.equal(ratingCategory(900), 'rapid');
  });

  it('rejects unaudited fields, invalid settings, unrated clocks, and malformed IDs', () => {
    for (const input of [
      {},
      { matchType: 'public', initialTime: 300, increment: 0, hostColor: 'white' },
      { matchType: 'rated', initialTime: null, increment: 0, hostColor: 'white' },
      { matchType: 'casual', initialTime: 59, increment: 0, hostColor: 'white' },
      { matchType: 'casual', initialTime: 60, increment: 31, hostColor: 'white' },
      { matchType: 'casual', initialTime: 60, increment: 0, hostColor: 'random' },
      { matchType: 'casual', initialTime: 60, increment: 0, hostColor: 'white', guestUid: 'spoof' },
    ]) assert.throws(() => parseCreateRoom(input), MultiplayerError);
    assert.equal(validRoomId('K8X92P'), true);
    assert.equal(validRoomId('bad'), false);
    assert.equal(validRoomId('K8X92PK8X92'), true);
  });
});
