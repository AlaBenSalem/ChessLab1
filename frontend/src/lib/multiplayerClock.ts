export function shouldAcceptClockSnapshot(
  incomingAt: number,
  incomingRevision: number,
  currentAt: number,
  currentRevision: number,
): boolean {
  return incomingAt > currentAt || (incomingAt === currentAt && incomingRevision > currentRevision);
}

/** Measures only local elapsed time since receipt; client wall-clock skew is never used. */
export function elapsedSinceClockSnapshot(receivedAtMonotonicMs: number, nowMonotonicMs: number): number {
  return Math.max(0, nowMonotonicMs - receivedAtMonotonicMs);
}

/** The server confirms flag fall through a finished room; playing clocks stay above zero until then. */
export function localClockRemainingMs(
  authoritativeMs: number,
  elapsedMs: number,
  running: boolean,
  finished: boolean,
): number {
  const remaining = Math.max(0, authoritativeMs - (running ? elapsedMs : 0));
  return running && !finished ? Math.max(1000, remaining) : remaining;
}
