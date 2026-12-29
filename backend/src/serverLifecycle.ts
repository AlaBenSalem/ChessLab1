type Signal = 'SIGTERM' | 'SIGINT';

interface LifecycleOptions {
  startRecovery?: () => Promise<NodeJS.Timeout>;
  listen: () => void;
  close: (done: () => void) => void;
  stopTimers: () => void;
  onStartupError: (error: unknown) => void;
  onShutdownTimeout?: () => void;
  shutdownTimeoutMs?: number;
}

/** Coordinates recovery startup and termination so a late recovery cannot reopen the server. */
export function createServerLifecycle(options: LifecycleOptions) {
  let state: 'idle' | 'starting' | 'listening' | 'stopping' | 'stopped' = 'idle';
  let recoverySweep: NodeJS.Timeout | undefined;
  let startupTask: Promise<void> | undefined;
  let shutdownTask: Promise<void> | undefined;

  const start = (): Promise<void> => {
    if (state !== 'idle') return startupTask ?? Promise.resolve();
    state = 'starting';
    startupTask = (async () => {
      try {
        recoverySweep = options.startRecovery ? await options.startRecovery() : undefined;
        if (state !== 'starting') {
          if (recoverySweep) clearInterval(recoverySweep);
          options.stopTimers();
          return;
        }
        options.listen();
        state = 'listening';
      } catch (error) {
        if (state === 'starting') options.onStartupError(error);
      }
    })();
    return startupTask;
  };

  const shutdown = (signal: Signal): Promise<void> => {
    if (shutdownTask) return shutdownTask;
    if (state === 'stopped') return Promise.resolve();
    state = 'stopping';
    if (recoverySweep) clearInterval(recoverySweep);
    options.stopTimers();

    shutdownTask = new Promise(resolve => {
      let completed = false;
      const finish = () => {
        if (completed) return;
        completed = true;
        clearTimeout(timeout);
        state = 'stopped';
        resolve();
      };
      const timeout = setTimeout(() => {
        options.onShutdownTimeout?.();
        finish();
      }, options.shutdownTimeoutMs ?? 10_000);

      try {
        options.close(() => {
          void (startupTask ?? Promise.resolve()).then(finish, finish);
        });
      } catch {
        void (startupTask ?? Promise.resolve()).then(finish, finish);
      }
      void signal;
    });
    return shutdownTask;
  };

  return { start, shutdown, get state() { return state; } };
}
