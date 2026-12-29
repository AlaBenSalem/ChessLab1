import { describe, expect, it } from 'vitest';
import { claimGameSave } from './gameSaveGuard';

describe('claimGameSave', () => {
  it('allows the first completion save and blocks repeated completion events', () => {
    const attempted = new Set<string>();
    expect(claimGameSave(attempted, 'user-a:session-1')).toBe(true);
    expect(claimGameSave(attempted, 'user-a:session-1')).toBe(false);
  });

  it('allows a new session and keeps users separate', () => {
    const attempted = new Set(['user-a:session-1']);
    expect(claimGameSave(attempted, 'user-a:session-2')).toBe(true);
    expect(claimGameSave(attempted, 'user-b:session-1')).toBe(true);
  });
});
