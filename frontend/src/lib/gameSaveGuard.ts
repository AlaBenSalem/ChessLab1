/** Claims one automatic save attempt per authenticated game session. */
export function claimGameSave(attemptedSessions: Set<string>, saveKey: string): boolean {
  if (attemptedSessions.has(saveKey)) return false;
  attemptedSessions.add(saveKey);
  return true;
}
