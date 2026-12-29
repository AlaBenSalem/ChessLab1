import type { MatchType, PlayerColor, RatingCategory } from './multiplayer.types.js';
import { MultiplayerError } from './multiplayer.types.js';

export interface CreateRoomSettings {
  matchType: MatchType;
  initialTime: number | null;
  increment: number;
  hostColor: PlayerColor;
}

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function parseCreateRoom(value: unknown): CreateRoomSettings {
  if (!record(value)) throw new MultiplayerError('invalid_request', 'Room settings are required.');
  if (Object.keys(value).some(key => !['matchType', 'initialTime', 'increment', 'hostColor'].includes(key))) {
    throw new MultiplayerError('invalid_request', 'Room settings contain unsupported fields.');
  }
  const matchType = value.matchType;
  const initialTime = value.initialTime;
  const increment = value.increment;
  const hostColor = value.hostColor;
  if (matchType !== 'casual' && matchType !== 'rated') {
    throw new MultiplayerError('invalid_match_type', 'Choose a casual or rated match.');
  }
  if (initialTime !== null && (!Number.isInteger(initialTime) || ![60, 180, 300, 600, 900, 1800].includes(initialTime as number))) {
    throw new MultiplayerError('invalid_time_control', 'Choose a supported time control.');
  }
  if (!Number.isInteger(increment) || (increment as number) < 0 || (increment as number) > 30) {
    throw new MultiplayerError('invalid_time_control', 'Increment must be between 0 and 30 seconds.');
  }
  if (hostColor !== 'white' && hostColor !== 'black') {
    throw new MultiplayerError('invalid_color', 'Choose white or black.');
  }
  if (matchType === 'rated' && initialTime === null) {
    throw new MultiplayerError('rated_requires_clock', 'Rated matches require a clock.');
  }
  return {
    matchType,
    initialTime: initialTime as number | null,
    increment: increment as number,
    hostColor,
  };
}

export function ratingCategory(initialTime: number): RatingCategory {
  if (initialTime <= 180) return 'bullet';
  if (initialTime <= 600) return 'blitz';
  return 'rapid';
}

export function validRoomId(value: string): boolean {
  return /^[A-Za-z0-9_-]{6,24}$/.test(value);
}

export function oppositeColor(color: PlayerColor): PlayerColor {
  return color === 'white' ? 'black' : 'white';
}
