export interface AbandonmentSeatState {
  uid: string;
  connected: boolean;
  deadline: number | null;
}

export const ABANDONMENT_DURATION_MS = 30_000;
export const MUTUAL_DISCONNECT_DURATION_MS = 15_000;

export function clockDeadlineFromSnapshot(snapshotAt: number, activeSince: number, remainingMs: number | null): number {
  if (remainingMs === null) return Number.NaN;
  const anchor = Number.isFinite(snapshotAt) ? snapshotAt : activeSince;
  return Number.isFinite(anchor) ? anchor + remainingMs : Number.NaN;
}

/** ChessLab's configurable turn-aware grace, in milliseconds. */
export function reconnectGraceMs(baseSeconds: number | null, incrementSeconds: number): number {
  const base = baseSeconds ?? 0;
  return Math.min(180, Math.max(30, 0.1 * (base + 40 * incrementSeconds))) * 1000;
}

export function configuredDisconnectPolicy(): 'legacy-pause' | 'turn-aware-grace' {
  return process.env.MULTIPLAYER_DISCONNECT_POLICY === 'turn-aware-grace'
    ? 'turn-aware-grace'
    : 'legacy-pause';
}

export function isTurnAware(room: { settings: { disconnectPolicy?: string } }): boolean {
  return room.settings.disconnectPolicy === 'turn-aware-grace';
}

export type AbandonmentOutcome = { winnerUid: string | null; reason: 'abandonment' | 'mutual_abandonment' } | null;

/** Returns an outcome only after the persisted server deadline has passed. */
export function resolveAbandonment(host: AbandonmentSeatState, guest: AbandonmentSeatState, now: number): AbandonmentOutcome {
  const hostDue = host.deadline !== null && host.deadline <= now;
  const guestDue = guest.deadline !== null && guest.deadline <= now;
  if (!hostDue && !guestDue) return null;
  if (!host.connected && !guest.connected) {
    if (host.deadline === null || guest.deadline === null || !hostDue || !guestDue) return null;
    return { winnerUid: null, reason: 'mutual_abandonment' };
  }
  if (hostDue && guest.connected) return { winnerUid: guest.uid, reason: 'abandonment' };
  if (guestDue && host.connected) return { winnerUid: host.uid, reason: 'abandonment' };
  return null;
}

export interface ConnectionState {
  connected: boolean;
  socketIds: string[];
  disconnectedAt: number | null;
  abandonmentDeadline: number | null;
}

export function removeSocket(connection: ConnectionState, socketId: string, now: number, activeGame: boolean): ConnectionState {
  if (!connection.socketIds.includes(socketId)) return connection;
  const socketIds = connection.socketIds.filter(id => id !== socketId);
  if (socketIds.length > 0) return { ...connection, connected: true, socketIds };
  if (!connection.connected) return connection;
  return { connected: false, socketIds: [], disconnectedAt: now, abandonmentDeadline: activeGame ? now + ABANDONMENT_DURATION_MS : null };
}

export function addSocket(connection: ConnectionState, socketId: string, now: number): ConnectionState | null {
  if (connection.abandonmentDeadline !== null && connection.abandonmentDeadline <= now) return null;
  return {
    connected: true,
    socketIds: connection.socketIds.includes(socketId) ? connection.socketIds : [...connection.socketIds, socketId],
    disconnectedAt: null,
    abandonmentDeadline: null,
  };
}
