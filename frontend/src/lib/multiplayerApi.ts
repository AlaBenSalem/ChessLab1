import type { User } from 'firebase/auth';
import { authenticatedFetch } from '../auth/authenticatedFetch';

export type PlayerColor = 'white' | 'black';
export type MatchType = 'casual' | 'rated';
export type RoomStatus = 'waiting' | 'ready' | 'playing' | 'finished' | 'cancelled' | 'expired';
export type Seat = 'host' | 'guest';

export interface MultiplayerRoom {
  roomId: string;
  host: { uid: string; displayName: string; color: PlayerColor };
  guest: { uid: string; displayName: string; color: PlayerColor } | null;
  status: RoomStatus;
  matchType: MatchType;
  settings: { initialTime: number | null; increment: number; hostColor: PlayerColor; ratingCategory: 'bullet' | 'blitz' | 'rapid'; disconnectPolicy?: 'legacy-pause' | 'turn-aware-grace' };
  clockSnapshotAt: string;
  game: {
    fen: string;
    pgn: string;
    turn: PlayerColor;
    moveNumber: number;
    whiteTimeMs: number | null;
    blackTimeMs: number | null;
    activeSince: string | null;
    drawOfferUid: string | null;
    clockRevision?: number;
  };
  connections: Record<Seat, { connected: boolean; disconnectedAt: string | null; abandonmentDeadline: string | null }>;
  result: { winnerUid: string | null; loserUid: string | null; reason: string } | null;
  createdAt: string;
  expiresAt: string;
  finishedAt: string | null;
}

const apiBase = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/$/, '');
export const multiplayerSocketUrl = () => apiBase || window.location.origin;

export class MultiplayerApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'MultiplayerApiError';
    this.status = status;
  }
}

async function request<T>(user: User, path: string, init?: RequestInit): Promise<T> {
  const response = await authenticatedFetch(user, `${apiBase}${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });
  const body = await response.json().catch(() => ({})) as { room?: MultiplayerRoom; error?: { message?: string } };
  if (!response.ok) throw new MultiplayerApiError(body.error?.message ?? 'The multiplayer request could not be completed.', response.status);
  return body as T;
}

export async function createRoom(user: User, settings: {
  matchType: MatchType; initialTime: number | null; increment: number; hostColor: PlayerColor;
}): Promise<MultiplayerRoom> {
  return (await request<{ room: MultiplayerRoom }>(user, '/api/multiplayer/rooms', {
    method: 'POST', body: JSON.stringify(settings),
  })).room;
}

export async function joinRoom(user: User, roomId: string): Promise<MultiplayerRoom> {
  return (await request<{ room: MultiplayerRoom }>(user, `/api/multiplayer/rooms/${encodeURIComponent(roomId)}/join`, { method: 'POST' })).room;
}

export async function getRoom(user: User, roomId: string): Promise<MultiplayerRoom> {
  return (await request<{ room: MultiplayerRoom }>(user, `/api/multiplayer/rooms/${encodeURIComponent(roomId)}`)).room;
}

export async function cancelRoom(user: User, roomId: string): Promise<MultiplayerRoom> {
  return (await request<{ room: MultiplayerRoom }>(user, `/api/multiplayer/rooms/${encodeURIComponent(roomId)}/cancel`, { method: 'POST' })).room;
}

export const invitationUrl = (roomId: string) => `${window.location.origin}/room/${encodeURIComponent(roomId)}`;
