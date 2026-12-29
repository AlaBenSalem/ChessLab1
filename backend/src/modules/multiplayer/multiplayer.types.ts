import type { Timestamp } from 'firebase-admin/firestore';

export type RoomStatus = 'waiting' | 'ready' | 'playing' | 'finished' | 'cancelled' | 'expired';
export type MatchType = 'casual' | 'rated';
export type Seat = 'host' | 'guest';
export type PlayerColor = 'white' | 'black';
export type RatingCategory = 'bullet' | 'blitz' | 'rapid';
export type DisconnectPolicy = 'legacy-pause' | 'turn-aware-grace';

export interface RoomPlayer {
  uid: string;
  displayName: string;
  color: PlayerColor;
}

export interface RoomConnection {
  connected: boolean;
  socketIds: string[];
  disconnectedAt: Timestamp | null;
  abandonmentDeadline: Timestamp | null;
}

export interface MultiplayerRoom {
  roomId: string;
  host: RoomPlayer;
  guest: RoomPlayer | null;
  status: RoomStatus;
  matchType: MatchType;
  settings: {
    initialTime: number | null;
    increment: number;
    hostColor: PlayerColor;
    ratingCategory: RatingCategory;
    /** Missing on pre-policy rooms; those rooms retain legacy pause behavior. */
    disconnectPolicy?: DisconnectPolicy;
  };
  game: {
    fen: string;
    pgn: string;
    turn: PlayerColor;
    moveNumber: number;
    whiteTimeMs: number | null;
    blackTimeMs: number | null;
    activeSince: Timestamp | null;
    drawOfferUid: string | null;
    clockRevision?: number;
  };
  connections: { host: RoomConnection; guest: RoomConnection };
  result: { winnerUid: string | null; loserUid: string | null; reason: string } | null;
  createdAt: Timestamp;
  expiresAt: Timestamp;
  finishedAt: Timestamp | null;
}

export interface RoomSnapshot extends Omit<MultiplayerRoom, 'createdAt' | 'expiresAt' | 'finishedAt' | 'connections' | 'game'> {
  createdAt: string;
  expiresAt: string;
  finishedAt: string | null;
  /** Server time at which the remaining milliseconds in this snapshot were calculated. */
  clockSnapshotAt: string;
  game: Omit<MultiplayerRoom['game'], 'activeSince'> & { activeSince: string | null };
  connections: Record<Seat, {
    connected: boolean;
    disconnectedAt: string | null;
    abandonmentDeadline: string | null;
  }>;
}

export class MultiplayerError extends Error {
  constructor(readonly code: string, message: string, readonly status = 400) {
    super(message);
    this.name = 'MultiplayerError';
  }
}
