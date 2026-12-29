import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { createServerLifecycle } from './serverLifecycle.js';

const pending: Array<() => void> = [];
afterEach(() => { for (const stop of pending.splice(0)) stop(); });

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

function fixture(startRecovery?: () => Promise<NodeJS.Timeout>, onShutdownTimeout?: () => void) {
  const events: string[] = [];
  let closeCount = 0;
  const lifecycle = createServerLifecycle({
    startRecovery,
    listen: () => events.push('listen'),
    close: done => { closeCount += 1; setImmediate(done); },
    stopTimers: () => events.push('stopTimers'),
    onStartupError: () => events.push('startupError'),
    onShutdownTimeout,
    shutdownTimeoutMs: 100,
  });
  return { lifecycle, events, closeCount: () => closeCount };
}

describe('server startup and shutdown lifecycle', () => {
  it('starts normally and closes after a signal', async () => {
    const app = fixture();
    await app.lifecycle.start();
    assert.deepEqual(app.events, ['listen']);
    await app.lifecycle.shutdown('SIGTERM');
    assert.equal(app.closeCount(), 1);
    assert.equal(app.lifecycle.state, 'stopped');
  });

  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    it(`${signal} during recovery prevents listening and stops returned sweeps`, async () => {
      const recovery = deferred<NodeJS.Timeout>();
      let ticks = 0;
      const timer = setInterval(() => { ticks += 1; }, 5);
      pending.push(() => clearInterval(timer));
      const app = fixture(() => recovery.promise);
      const startup = app.lifecycle.start();
      const shutdown = app.lifecycle.shutdown(signal);
      assert.equal(app.lifecycle.state, 'stopping');
      recovery.resolve(timer);
      await Promise.all([startup, shutdown]);
      assert.equal(app.events.includes('listen'), false);
      const ticksAtShutdown = ticks;
      await new Promise(resolve => setTimeout(resolve, 15));
      assert.equal(ticks, ticksAtShutdown);
      assert.equal(app.closeCount(), 1);
    });
  }

  it('stops a listening server and ignores duplicate termination signals', async () => {
    const app = fixture();
    await app.lifecycle.start();
    const first = app.lifecycle.shutdown('SIGTERM');
    const second = app.lifecycle.shutdown('SIGINT');
    assert.equal(first, second);
    await Promise.all([first, second]);
    assert.equal(app.closeCount(), 1);
    assert.equal(app.events.filter(value => value === 'stopTimers').length, 1);
  });

  it('does not listen if recovery fails during shutdown', async () => {
    const recovery = deferred<NodeJS.Timeout>();
    const app = fixture(() => recovery.promise);
    const startup = app.lifecycle.start();
    const shutdown = app.lifecycle.shutdown('SIGTERM');
    recovery.reject(new Error('recovery failed'));
    await Promise.all([startup, shutdown]);
    assert.equal(app.events.includes('listen'), false);
    assert.equal(app.events.includes('startupError'), false);
  });

  it('fires the bounded shutdown handler while recovery is still pending and blocks late listening', async () => {
    const recovery = deferred<NodeJS.Timeout>();
    let timedOut = false;
    const app = fixture(() => recovery.promise, () => { timedOut = true; });
    const startup = app.lifecycle.start();
    await app.lifecycle.shutdown('SIGTERM');
    assert.equal(timedOut, true);
    recovery.resolve(setInterval(() => undefined, 10_000));
    await startup;
    assert.equal(app.events.includes('listen'), false);
  });
});
