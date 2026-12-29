import { describe, expect, it } from "vitest";
import { elapsedSinceClockSnapshot, localClockRemainingMs, shouldAcceptClockSnapshot } from "./multiplayerClock";

describe("multiplayer clock snapshots", () => {
  it("accepts newer snapshots and rejects older timestamps or revisions", () => {
    expect(shouldAcceptClockSnapshot(2000, 3, 1000, 4)).toBe(true);
    expect(shouldAcceptClockSnapshot(1000, 4, 2000, 3)).toBe(false);
    expect(shouldAcceptClockSnapshot(2000, 2, 2000, 3)).toBe(false);
    expect(shouldAcceptClockSnapshot(2000, 3, 2000, 3)).toBe(false);
  });

  it("uses monotonic elapsed time without depending on client wall-clock skew", () => {
    expect(elapsedSinceClockSnapshot(500, 700)).toBe(200);
    // A backgrounded tab still loses elapsed time even when no animation ticks ran.
    expect(elapsedSinceClockSnapshot(500, 15_500)).toBe(15_000);
  });

  it("keeps a playing clock above zero until the server confirms timeout", () => {
    expect(localClockRemainingMs(300, 299_500, true, false)).toBe(1000);
    expect(localClockRemainingMs(300, 400, true, false)).toBe(1000);
    expect(localClockRemainingMs(300, 400, true, true)).toBe(0);
    expect(localClockRemainingMs(300, 900, false, false)).toBe(300);
  });
});
