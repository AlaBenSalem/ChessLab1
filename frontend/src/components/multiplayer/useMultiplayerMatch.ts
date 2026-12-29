import { useCallback, useEffect, useRef, useState } from "react";
import { Chess, type Square } from "chess.js";
import { io, type Socket } from "socket.io-client";
import type { User } from "firebase/auth";
import { elapsedSinceClockSnapshot, shouldAcceptClockSnapshot } from "../../lib/multiplayerClock";
import {
  cancelRoom,
  createRoom,
  getRoom,
  invitationUrl,
  joinRoom,
  MultiplayerApiError,
  multiplayerSocketUrl,
  type MatchType,
  type MultiplayerRoom,
  type PlayerColor,
  type Seat,
} from "../../lib/multiplayerApi";

interface Options {
  user: User | null;
  roomId: string | null;
  onRoomIdChange: (roomId: string | null) => void;
}

interface PendingMove {
  from: Square;
  to: Square;
  promotion?: "q" | "r" | "b" | "n";
}

const otherSeat = (seat: Seat): Seat => seat === "host" ? "guest" : "host";

function historyFromRoom(room: MultiplayerRoom) {
  const chess = new Chess();
  if (room.game.pgn) chess.loadPgn(room.game.pgn);
  else chess.load(room.game.fen);
  return chess.history({ verbose: true });
}

export function readInvitationRoomId(value: string): string | null {
  const input = value.trim();
  if (!input) return null;
  try {
    const url = new URL(input, window.location.origin);
    const match = url.pathname.match(/^\/room\/([^/]+)\/?$/);
    if (match) return decodeURIComponent(match[1]!);
  } catch {
    // Treat it as a room ID below.
  }
  const match = input.match(/(?:^|\/room\/)([a-zA-Z0-9_-]{6,24})\/?$/);
  return match?.[1] ?? null;
}

export function useMultiplayerMatch({ user, roomId, onRoomIdChange }: Options) {
  const [room, setRoom] = useState<MultiplayerRoom | null>(null);
  const [loading, setLoading] = useState(Boolean(roomId));
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [connected, setConnected] = useState(false);
  const [movePending, setMovePending] = useState(false);
  const [reconnectedDeadline, setReconnectedDeadline] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [clockElapsedMs, setClockElapsedMs] = useState(0);
  const socketRef = useRef<Socket | null>(null);
  const pendingMoveRef = useRef<PendingMove | null>(null);
  const clockAnchorRef = useRef<number | null>(null);

  useEffect(() => {
    if (!user || !roomId) {
      setRoom(null);
      setLoading(false);
      setConnected(false);
      return;
    }

    let active = true;
    let socket: Socket | undefined;
    let heartbeat: number | undefined;
    let foregroundRefresh: (() => void) | undefined;
    let latestSnapshotAt = Number.NEGATIVE_INFINITY;
    let latestClockRevision = -1;
    const applyRoom = (next: MultiplayerRoom) => {
      const stamp = Date.parse(next.clockSnapshotAt);
      if (!Number.isFinite(stamp)) return false;
      const snapshotAt = stamp;
      const revision = next.game.clockRevision ?? 0;
      if (!shouldAcceptClockSnapshot(snapshotAt, revision, latestSnapshotAt, latestClockRevision)) return false;
      latestSnapshotAt = snapshotAt;
      latestClockRevision = revision;
      clockAnchorRef.current = performance.now();
      setClockElapsedMs(0);
      setRoom(next);
      return true;
    };
    setLoading(true);
    setError(null);

    void (async () => {
      try {
        let initialRoom: MultiplayerRoom;
        try {
          initialRoom = await getRoom(user, roomId);
        } catch (cause) {
          if (!(cause instanceof MultiplayerApiError) || cause.status !== 403) throw cause;
          initialRoom = await joinRoom(user, roomId);
        }
        if (!active) return;
        applyRoom(initialRoom);
        socket = io(multiplayerSocketUrl(), {
          transports: ["websocket", "polling"],
          auth: callback => {
            void user.getIdToken().then(token => callback({ token })).catch(() => callback({}));
          },
        });
        socketRef.current = socket;
        socket.on("connect", () => {
          if (!active) return;
          setConnected(true);
          socket?.emit("room:join", { roomId });
        });
        socket.on("disconnect", () => {
          if (active) setConnected(false);
        });
        socket.on("room:state", (next: MultiplayerRoom) => {
          if (!active || next.roomId !== roomId) return;
          if (!applyRoom(next)) return;
          setError(null);
          const pending = pendingMoveRef.current;
          if (pending && next.status !== "finished") {
            try {
              const lastMove = historyFromRoom(next).at(-1);
              if (lastMove?.from === pending.from && lastMove.to === pending.to && lastMove.promotion === pending.promotion) {
                pendingMoveRef.current = null;
                setMovePending(false);
              }
            } catch {
              // The next authoritative room update will reconcile an incomplete PGN.
            }
          } else if (next.status === "finished") {
            pendingMoveRef.current = null;
            setMovePending(false);
          }
        });
        socket.on("room:error", (value: { message?: string }) => {
          if (!active) return;
          pendingMoveRef.current = null;
          setMovePending(false);
          setError(value.message ?? "The room connection failed.");
        });
        socket.on("connect_error", () => {
          if (active) {
            setConnected(false);
            setError("Could not connect to the ChessLab game server. Reconnecting…");
          }
        });
        socket.on("player:reconnected", (event: { uid?: string; deadline?: string | null }) => {
          if (active) {
            setError(null);
            if (event.uid === user.uid && event.deadline) setReconnectedDeadline(event.deadline);
          }
        });
        socket.on("game:finished", (event: { room?: MultiplayerRoom }) => {
          if (active && event.room?.roomId === roomId) applyRoom(event.room);
        });
        heartbeat = window.setInterval(() => socket?.emit("player:heartbeat", { roomId }), 10_000);
        foregroundRefresh = () => {
          if (document.visibilityState === "visible") socket?.emit("player:heartbeat", { roomId });
        };
        document.addEventListener("visibilitychange", foregroundRefresh);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not open this invitation.");
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      if (heartbeat !== undefined) window.clearInterval(heartbeat);
      if (foregroundRefresh) document.removeEventListener("visibilitychange", foregroundRefresh);
      socket?.emit("room:leave", { roomId });
      socket?.disconnect();
      if (socketRef.current === socket) socketRef.current = null;
      clockAnchorRef.current = null;
      setConnected(false);
    };
  }, [roomId, user]);

  useEffect(() => {
    if (!room) return;
    const timer = window.setInterval(() => {
      setNow(Date.now());
      if (clockAnchorRef.current !== null) {
        setClockElapsedMs(elapsedSinceClockSnapshot(
          clockAnchorRef.current,
          performance.now(),
        ));
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [room]);

  const currentSeat: Seat | null = room && user
    ? room.host.uid === user.uid ? "host" : room.guest?.uid === user.uid ? "guest" : null
    : null;
  const ownPlayer = room && currentSeat ? room[currentSeat] : null;
  const opponentSeat = currentSeat ? otherSeat(currentSeat) : null;
  const opponent = room && opponentSeat ? room[opponentSeat] : null;
  const active = Boolean(room && ["ready", "playing", "finished"].includes(room.status));
  const isHost = Boolean(room && user && room.host.uid === user.uid);
  const invitation = roomId ? invitationUrl(roomId) : "";

  const create = useCallback(async (settings: {
    matchType: MatchType;
    initialTime: number | null;
    increment: number;
    hostColor: PlayerColor;
  }) => {
    if (!user) return;
    setCreating(true);
    setError(null);
    try {
      const created = await createRoom(user, settings);
      setRoom(created);
      onRoomIdChange(created.roomId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The room could not be created.");
    } finally {
      setCreating(false);
    }
  }, [onRoomIdChange, user]);

  const joinInvitation = useCallback((input: string) => {
    const nextRoomId = readInvitationRoomId(input);
    if (!nextRoomId) {
      setError("Enter a valid ChessLab room link or room ID.");
      return false;
    }
    setError(null);
    onRoomIdChange(nextRoomId);
    return true;
  }, [onRoomIdChange]);

  const copyInvitation = useCallback(async () => {
    if (!invitation) return;
    try {
      await navigator.clipboard.writeText(invitation);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Copy was unavailable in this browser. Copy the invitation link from the field.");
    }
  }, [invitation]);

  const cancelWaitingRoom = useCallback(async () => {
    if (!room || !user || !isHost || room.status !== "waiting") return;
    try {
      await cancelRoom(user, room.roomId);
      setRoom(null);
      onRoomIdChange(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The waiting room could not be cancelled.");
    }
  }, [isHost, onRoomIdChange, room, user]);

  const submitMove = useCallback((from: Square, to: Square, promotion?: "q" | "r" | "b" | "n") => {
    if (!room || !currentSeat || !ownPlayer || room.status !== "playing" || movePending || !socketRef.current?.connected) return false;
    if (!room.connections[currentSeat].connected || room.game.turn !== ownPlayer.color) return false;
    try {
      const position = new Chess(room.game.fen);
      position.move({ from, to, ...(promotion ? { promotion } : {}) });
    } catch {
      return false;
    }
    const pending = { from, to, ...(promotion ? { promotion } : {}) } as PendingMove;
    pendingMoveRef.current = pending;
    setMovePending(true);
    setError(null);
    socketRef.current.emit("game:move", { roomId: room.roomId, ...pending, requestId: crypto.randomUUID() });
    return true;
  }, [currentSeat, movePending, ownPlayer, room]);

  const offerDraw = useCallback((accept = false) => {
    if (room?.status !== "playing") return;
    socketRef.current?.emit("game:draw-offer", { roomId: room.roomId, accept });
  }, [room]);

  const resign = useCallback(() => {
    if (room?.status !== "playing") return;
    socketRef.current?.emit("game:resign", { roomId: room.roomId });
  }, [room]);

  const abandonView = useCallback(async () => {
    if (room?.status === "waiting" && isHost) await cancelWaitingRoom();
  }, [cancelWaitingRoom, isHost, room?.status]);

  return {
    room,
    roomId,
    loading,
    creating,
    error,
    setError,
    copied,
    connected,
    movePending,
    reconnectedDeadline,
    now,
    clockElapsedMs,
    currentSeat,
    ownPlayer,
    opponentSeat,
    opponent,
    isHost,
    active,
    invitation,
    create,
    joinInvitation,
    copyInvitation,
    cancelWaitingRoom,
    abandonView,
    submitMove,
    offerDraw,
    resign,
  };
}
