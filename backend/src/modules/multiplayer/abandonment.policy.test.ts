import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addSocket, clockDeadlineFromSnapshot, reconnectGraceMs, removeSocket, resolveAbandonment } from './abandonment.policy.js';

describe('multiplayer disconnect policy', () => {
  it('schedules a clock snapshot from its snapshot time without subtracting elapsed time twice', () => {
    assert.equal(clockDeadlineFromSnapshot(20_000, 10_000, 5_000), 25_000);
    assert.equal(clockDeadlineFromSnapshot(Number.NaN, 10_000, 5_000), 15_000);
    assert.ok(Number.isNaN(clockDeadlineFromSnapshot(20_000, 10_000, null)));
  });
  it('computes a bounded turn-aware reconnect grace from base time and increment', () => {
    assert.equal(reconnectGraceMs(180, 0), 30_000);
    assert.equal(reconnectGraceMs(300, 5), 50_000);
    assert.equal(reconnectGraceMs(900, 10), 130_000);
    assert.equal(reconnectGraceMs(1800, 30), 180_000);
    assert.equal(reconnectGraceMs(null, 0), 30_000);
  });
  it('uses the connected opponent as winner only after the persisted 30 second deadline', () => {
    const host = { uid: 'host', connected: false, deadline: 31_000 };
    const guest = { uid: 'guest', connected: true, deadline: null };
    assert.equal(resolveAbandonment(host, guest, 30_999), null);
    assert.deepEqual(resolveAbandonment(host, guest, 31_000), { winnerUid: 'guest', reason: 'abandonment' });
  });

  it('waits for both independent deadlines and resolves simultaneous disconnects as a draw', () => {
    const host = { uid: 'host', connected: false, deadline: 31_000 };
    const guest = { uid: 'guest', connected: false, deadline: 41_000 };
    assert.equal(resolveAbandonment(host, guest, 31_000), null);
    assert.deepEqual(resolveAbandonment(host, guest, 41_000), { winnerUid: null, reason: 'mutual_abandonment' });
  });

  it('does not create a deadline until the final socket for a user disconnects', () => {
    const connected = { connected: true, socketIds: ['one', 'two'], disconnectedAt: null, abandonmentDeadline: null };
    assert.deepEqual(removeSocket(connected, 'one', 500, true), {
      connected: true, socketIds: ['two'], disconnectedAt: null, abandonmentDeadline: null,
    });
    assert.deepEqual(removeSocket({ ...connected, socketIds: ['two'] }, 'two', 500, true), {
      connected: false, socketIds: [], disconnectedAt: 500, abandonmentDeadline: 30_500,
    });
  });

  it('makes duplicate disconnect and duplicate socket events idempotent', () => {
    const disconnected = { connected: false, socketIds: [], disconnectedAt: 500, abandonmentDeadline: 30_500 };
    assert.equal(removeSocket(disconnected, 'missing', 800, true), disconnected);
    assert.deepEqual(addSocket(disconnected, 'new', 20_000), {
      connected: true, socketIds: ['new'], disconnectedAt: null, abandonmentDeadline: null,
    });
    assert.equal(addSocket(disconnected, 'late', 30_501), null);
  });

  it('does not award a win if the connected seat has no player deadline', () => {
    assert.equal(resolveAbandonment(
      { uid: 'host', connected: false, deadline: 31_000 },
      { uid: 'guest', connected: false, deadline: null },
      32_000,
    ), null);
  });
});
