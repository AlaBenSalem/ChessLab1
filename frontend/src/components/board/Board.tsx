import { useCallback, useEffect, useRef, useState } from "react";
import { FastForward, Flag, Rewind } from "lucide-react";
import { Chess } from "chess.js";
import type { Color, Square } from "chess.js";
import { getPiecesFromBoard } from "../../lib/boardUtils";
import { getBoardOrientation } from "../../lib/boardOrientation";
import {
  formatClock,
  getClockDisplay,
  type ClockDisplay,
} from "../../lib/clock";
import { localClockRemainingMs } from "../../lib/multiplayerClock";
import { getPgnResult, parseComputerResult } from "../../lib/gameResult";
import { buildPgn } from "../../lib/pgnExport";
import { selectBoardPosition } from "../../lib/boardMode";
import { claimGameSave } from "../../lib/gameSaveGuard";
import {
  getCelebrationStats,
  getCelebrationTitle,
  getTerminationReason,
} from "../../lib/gameCelebration";
import {
  getGameAnalysis,
  saveGame,
  saveGameAnalysis,
  type SavedGame,
  type SaveGameInput,
} from "../../lib/gamesApi";
import { useAuth } from "../../auth/AuthProvider";
import { getPlayerInfo, type PlayerInfo } from "../../lib/playerInfo";
import { useGameStore } from "../../store/gameStore";
import { useMute } from "../../hooks/useMute";
import { useGameAnalysis } from "../../hooks/useGameAnalysis";
import { useLiveEval } from "../../hooks/useLiveEval";
import { usePgnIO } from "../../hooks/usePgnIO";
import { useBoardInteraction } from "../../hooks/useBoardInteraction";
import {
  useComputerGame,
  DIFFICULTY_RANGE,
  TIME_CONTROLS,
} from "../../hooks/useComputerGame";
import { useBoardView } from "../../hooks/useBoardView";
import { useOpeningLookup } from "../../hooks/useOpeningLookup";
import { useMoveListAutoScroll } from "../../hooks/useMoveListAutoScroll";
import { useHistoryKeyboardNavigation } from "../../hooks/useHistoryKeyboardNavigation";
import { AnalysisPanel } from "./AnalysisPanel";
import { ChessBoard } from "./canvas/ChessBoard";
import { PromotionPicker } from "./canvas/PromotionPicker";
import { PgnImportModal } from "./modals/PgnImportModal";
import { PgnExportModal } from "./modals/PgnExportModal";
import { GameOverOverlay } from "./modals/GameOverOverlay";
import { GameHistoryPanel } from "./modals/GameHistoryPanel";
import {
  BOARD_THEME,
  PuzzleIntroPanel,
  PuzzleSidePanel,
  usePuzzleMode,
} from "../puzzles/PuzzleMode";
import { PrimaryRail } from "./layout/PrimaryRail";
import { ClockBox } from "./layout/ClockBox";
import { PlayerRow } from "./layout/PlayerRow";
import { MoveList } from "./layout/MoveList";
import { NavigationBar } from "./layout/NavigationBar";
import { GameInfoPanel } from "./layout/GameInfoPanel";
import { SetupPanel } from "./layout/SetupPanel";
import { FriendMatchPanel } from "../multiplayer/FriendMatchPanel";
import { useMultiplayerMatch } from "../multiplayer/useMultiplayerMatch";
import { EvalBar } from "../EvalBar/EvalBarr";
import { findKingSquare, type KingRole } from "./helpers";

const ROOT_CLASSES = [
  "relative isolate flex h-[100dvh] w-full flex-col overflow-hidden bg-[#1c1c1c] text-stone-100",
  "[--rail-w:56px] [--left-col:clamp(240px,22vw,340px)] [--right-col:clamp(250px,21vw,320px)]",
  "[--board-size:min(calc(100vw_-_1.5rem_-_var(--eval-w)),70dvh)]",
  "lg:flex-row",
  "lg:[--board-size:min(calc(100dvh_-_2rem),calc(100vw_-_var(--rail-w)_-_var(--left-col)_-_var(--right-col)_-_4rem_-_var(--eval-w)))]",
].join(" ");

const MAIN_CLASSES =
  "relative z-10 grid min-h-0 min-w-0 flex-1 grid-cols-1 auto-rows-max content-start gap-3 overflow-y-auto overscroll-contain " +
  "p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] " +
  "md:grid-cols-2 md:gap-4 " +
  "lg:grid-cols-[var(--left-col)_minmax(0,1fr)_var(--right-col)] lg:grid-rows-[minmax(0,1fr)] " +
  "lg:overflow-hidden lg:p-4";

interface BoardProps {
  userName: string;
  userEmail: string;
  onSignOut: () => void;
  onNavigate?: (path: string) => void;
  initialFriendMatchOpen?: boolean;
  initialFriendRoomId?: string | null;
  initialMode?: "game" | "puzzles" | "computer" | "history";
}

export function Board({
  userName,
  userEmail,
  onSignOut,
  onNavigate,
  initialFriendMatchOpen = false,
  initialFriendRoomId = null,
  initialMode = "game",
}: BoardProps) {
  const { user } = useAuth();
  const [friendMatchOpen, setFriendMatchOpen] = useState(initialFriendMatchOpen);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(initialFriendRoomId);
  const previousRoomProp = useRef(initialFriendRoomId);
  const previousFriendRoute = useRef(initialFriendMatchOpen);
  const [multiplayerStartedAt, setMultiplayerStartedAt] = useState<number | null>(null);
  const multiplayerRoomPly = useRef({ roomId: "", ply: 0, fen: "" });

  useEffect(() => {
    if (previousRoomProp.current === initialFriendRoomId) return;
    previousRoomProp.current = initialFriendRoomId;
    setActiveRoomId(initialFriendRoomId);
    if (initialFriendRoomId) setFriendMatchOpen(true);
  }, [initialFriendRoomId]);

  useEffect(() => {
    if (initialFriendMatchOpen !== previousFriendRoute.current) setFriendMatchOpen(initialFriendMatchOpen);
    previousFriendRoute.current = initialFriendMatchOpen;
  }, [initialFriendMatchOpen]);

  const changeRoomId = useCallback((roomId: string | null) => {
    setActiveRoomId(roomId);
    if (roomId) onNavigate?.(`/room/${encodeURIComponent(roomId)}`);
    else if (window.location.pathname === "/play/friend" || window.location.pathname.startsWith("/room/")) onNavigate?.("/");
  }, [onNavigate]);

  const multiplayer = useMultiplayerMatch({ user, roomId: activeRoomId, onRoomIdChange: changeRoomId });
  const setMultiplayerError = multiplayer.setError;
  const puzzleMode = usePuzzleMode(user);
  const enterPuzzleMode = puzzleMode.enter;
  const [gameHistoryOpen, setGameHistoryOpen] = useState(false);
  const initialModeStarted = useRef(false);
  const [gameOverDismissed, setGameOverDismissed] = useState(false);
  const [saveStatus, setSaveStatus] = useState<{
    sessionId: string;
    state: "saving" | "saved" | "error";
    message?: string;
    gameId?: string;
    ratingSnapshot?: SavedGame["ratingSnapshot"];
  } | null>(null);
  const attemptedSavesRef = useRef(new Set<string>());
  const persistedAnalysisRef = useRef(new Set<string>());
  const localStartedAtRef = useRef<number | null>(null);
  const [analysisReviewIndex, setAnalysisReviewIndex] = useState(-1);
  const [analysisPanelExpanded, setAnalysisPanelExpanded] = useState(true);
  const {
    chess,
    fen,
    selectedSquare,
    legalMoves,
    moves,
    viewIndex,
    selectSquare,
    movePiece,
    resetGame,
    setResultHeader,
    setViewIndex,
    firstMove,
    previousMove,
    nextMove,
    lastMoveInHistory,
    loadPgn,
    variationNodes,
    cursorId,
    preferredChildren,
    selectVariation,
    isImported,
    initialFen,
    gameSessionId,
  } = useGameStore();

  useEffect(() => {
    const room = multiplayer.room;
    if (!room || (room.status !== "playing" && room.status !== "finished")) return;

    if (multiplayerRoomPly.current.roomId !== room.roomId) {
      multiplayerRoomPly.current = { roomId: room.roomId, ply: 0, fen: "" };
      setMultiplayerStartedAt(Date.now());
      resetGame();
    } else if (multiplayerRoomPly.current.ply > 0 && useGameStore.getState().chess.fen() !== multiplayerRoomPly.current.fen) {
      useGameStore.getState().lastMoveInHistory();
      if (useGameStore.getState().chess.fen() !== multiplayerRoomPly.current.fen) {
        multiplayerRoomPly.current.ply = 0;
        resetGame();
      }
    }

    try {
      const authoritative = new Chess();
      if (room.game.pgn) authoritative.loadPgn(room.game.pgn);
      else authoritative.load(room.game.fen);
      const history = authoritative.history({ verbose: true });
      while (multiplayerRoomPly.current.ply < history.length) {
        const nextMove = history[multiplayerRoomPly.current.ply]!;
        if (!useGameStore.getState().movePiece(nextMove.from, nextMove.to, nextMove.promotion as "q" | "r" | "b" | "n" | undefined)) {
          setMultiplayerError("The server position could not be applied to the ChessLab board. Reopen the room to resynchronize.");
          break;
        }
        multiplayerRoomPly.current.ply += 1;
      }
      multiplayerRoomPly.current.fen = authoritative.fen();
      if (room.status === "finished" && room.result) {
        setResultHeader(room.result.winnerUid === null
          ? "1/2-1/2"
          : room.result.winnerUid === room.host.uid
            ? room.host.color === "white" ? "1-0" : "0-1"
            : room.host.color === "white" ? "0-1" : "1-0");
      }
    } catch {
      setMultiplayerError("The server game could not be loaded into the ChessLab board.");
    }
  }, [
    multiplayer.room,
    setMultiplayerError,
    resetGame,
    setResultHeader,
  ]);

  const { muted, toggleMute } = useMute();
  const [isFlipped, setIsFlipped] = useState(false);
  const [showEval, setShowEval] = useState(true);
  const currentChildren = cursorId
    ? (variationNodes[cursorId]?.children ?? [])
    : Object.values(variationNodes)
        .filter((node) => node.parentId === null)
        .map((node) => node.id);
  const atLineEnd = currentChildren.length === 0;

  const findOpening = useOpeningLookup();
  const analysis = useGameAnalysis(chess, fen);
  const analyzeQuick = analysis.analyzeQuick;
  const { isAnalyzing, activeStage, quickStatus, quickError, result } = analysis;
  const analysisReviewMode = Boolean((isAnalyzing && activeStage === 'full') || result?.stage === 'full');
  const displayedMoveIndex = analysisReviewMode
    ? analysisReviewIndex
    : viewIndex;
  const moveListRef = useMoveListAutoScroll(displayedMoveIndex, moves.length);
  const stepAnalysisBackward = useCallback(() => {
    setAnalysisReviewIndex((index) => Math.max(-1, index - 1));
  }, []);
  const stepAnalysisForward = useCallback(() => {
    setAnalysisReviewIndex((index) => Math.min(moves.length - 1, index + 1));
  }, [moves.length]);
  const jumpAnalysisToStart = useCallback(() => setAnalysisReviewIndex(-1), []);
  const jumpAnalysisToEnd = useCallback(
    () => setAnalysisReviewIndex(moves.length - 1),
    [moves.length],
  );

  useHistoryKeyboardNavigation({
    previousMove: puzzleMode.active
      ? puzzleMode.previousMove
      : analysisReviewMode
        ? stepAnalysisBackward
        : previousMove,
    nextMove: puzzleMode.active
      ? puzzleMode.nextMove
      : analysisReviewMode
        ? stepAnalysisForward
        : nextMove,
    firstMove: puzzleMode.active
      ? puzzleMode.firstMove
      : analysisReviewMode
        ? jumpAnalysisToStart
        : firstMove,
    lastMove: puzzleMode.active
      ? puzzleMode.lastMove
      : analysisReviewMode
        ? jumpAnalysisToEnd
        : lastMoveInHistory,
  });

  const computer = useComputerGame({
    chess,
    fen,
    moves,
    resetGame,
    movePiece,
    cancelAnalysis: analysis.cancelAnalysis,
    atLineEnd,
    paused: puzzleMode.active || friendMatchOpen || multiplayer.active,
  });
  const {
    colorChoice,
    setColorChoice,
    difficulty,
    setDifficulty,
    rated,
    setRated,
    timeControl,
    setTimeControl,
    computerMode,
    setupOpen,
    setSetupOpen,
    gameStarted,
    playerColor,
    computerColor,
    engineThinking,
    engineMessage,
    computerResult,
    computerClocks,
    gameDuration,
    engineError,
    computerGameOver,
    canHumanMove,
    startComputerGame,
    exitComputerGame,
    offerDraw,
    resign,
    prepareReset,
    prepareAnalysis,
  } = computer;

  useEffect(() => {
    if (multiplayer.room?.status === "playing" && computerMode) exitComputerGame();
  }, [computerMode, exitComputerGame, multiplayer.room?.status]);

  useEffect(() => {
    if (initialModeStarted.current) return;
    initialModeStarted.current = true;
    if (initialMode === "puzzles") enterPuzzleMode();
    else if (initialMode === "computer") setSetupOpen(true);
    else if (initialMode === "history" && user) setGameHistoryOpen(true);
  }, [enterPuzzleMode, initialMode, setSetupOpen, user]);

  const liveEval = useLiveEval(fen, !analysis.busy && !puzzleMode.active);

  // chess.js mutates in place, so read the headers on every render.
  const header = chess.header();
  const resultHeader = header.Result ?? "*";
  const multiplayerRoom = multiplayer.room;
  const multiplayerPlaying = multiplayerRoom?.status === "playing";
  const multiplayerFinished = multiplayerRoom?.status === "finished";
  const multiplayerOwnColor: Color | null = multiplayer.ownPlayer?.color === "white"
    ? "w"
    : multiplayer.ownPlayer?.color === "black" ? "b" : null;
  const multiplayerWinnerColor: Color | null = multiplayerRoom?.result?.winnerUid
    ? multiplayerRoom.host.uid === multiplayerRoom.result.winnerUid
      ? multiplayerRoom.host.color === "white" ? "w" : "b"
      : multiplayerRoom.guest?.color === "white" ? "w" : "b"
    : null;
  const multiplayerCanMove = Boolean(
    multiplayerPlaying &&
    multiplayer.connected &&
    multiplayer.currentSeat &&
    multiplayer.ownPlayer &&
    multiplayerRoom?.connections[multiplayer.currentSeat].connected &&
    multiplayerRoom.game.turn === multiplayer.ownPlayer.color &&
    !multiplayer.movePending,
  );

  const view = useBoardView({
    chess,
    moves,
    viewIndex: displayedMoveIndex,
    legalMoves,
    result,
    analysisEval: analysis.evalResult,
    liveEval,
    gameResultHeader: resultHeader,
    computerMode,
    computerResult,
    computerColor,
    playerColor,
  });
  const {
    activePly,
    viewingHistory: boardViewingHistory,
    displayChess: normalDisplayChess,
    displayLastMove,
    displayLegalMoves,
    capturedBy,
    materialDifference,
    whitePovEval,
    bestMoveArrows,
    isCheckmate,
    gameOver,
    turn,
    winnerColor,
    isComputerGameOver,
    statusText,
    kingRoles,
    barWinner,
  } = view;
  const effectiveGameOver = gameOver || Boolean(multiplayerFinished);
  const effectiveWinnerColor = multiplayerWinnerColor ?? winnerColor;
  const effectiveBarWinner = multiplayerWinnerColor ?? barWinner;
  const effectiveStatusText = multiplayerFinished && multiplayerRoom?.result
    ? multiplayerRoom.result.winnerUid === null
      ? `Draw · ${multiplayerRoom.result.reason.replaceAll("_", " ")}`
      : multiplayerRoom.result.winnerUid === user?.uid
        ? `You won by ${multiplayerRoom.result.reason.replaceAll("_", " ")}`
        : `You lost by ${multiplayerRoom.result.reason.replaceAll("_", " ")}`
    : multiplayerPlaying && multiplayer.ownPlayer
      ? multiplayerRoom?.game.turn === multiplayer.ownPlayer.color ? "Your move" : "Opponent to move"
      : statusText;
  const computerReviewing = computerMode && !atLineEnd;
  const viewingHistory = boardViewingHistory || computerReviewing;
  const activeChess = selectBoardPosition(
    puzzleMode.active,
    puzzleMode.position,
    chess,
  );
  const displayChess = selectBoardPosition(
    puzzleMode.active,
    puzzleMode.displayPosition,
    normalDisplayChess,
  );
  const activeSelectedSquare = puzzleMode.active
    ? puzzleMode.selected
    : selectedSquare;
  const activeLegalMoves = puzzleMode.active
    ? puzzleMode.legalMoves
    : legalMoves;
  const activeCanMove = puzzleMode.active
    ? Boolean(user && puzzleMode.puzzle) &&
      !puzzleMode.puzzle?.dailySolved &&
      !puzzleMode.pending &&
      !puzzleMode.reviewing &&
      !puzzleMode.solved
    : multiplayerPlaying
      ? multiplayerCanMove
      : canHumanMove;
  const activeLastMove = puzzleMode.active
    ? (puzzleMode.displayPosition.history({ verbose: true }).at(-1) ?? null)
    : displayLastMove;
  const puzzleCheckedKing =
    puzzleMode.active && displayChess.inCheck()
      ? findKingSquare(displayChess, displayChess.turn())
      : null;
  const activeKingRoles = puzzleMode.active
    ? new Map<Square, KingRole>(
        puzzleCheckedKing
          ? [
              [
                puzzleCheckedKing,
                puzzleMode.solved && displayChess.isCheckmate()
                  ? "loser"
                  : "check",
              ],
            ]
          : [],
      )
    : kingRoles;

  /* ── Orientation, players, clocks ── */

  const boardIsFlipped = multiplayerOwnColor ? (multiplayerOwnColor === "b") !== isFlipped : isFlipped;
  const {
    files: displayFiles,
    ranks: displayRanks,
    topColor,
    bottomColor,
  } = getBoardOrientation(boardIsFlipped);

  const playerContext = {
    headers: header,
    computerMode,
    computerColor,
    engineRating: DIFFICULTY_RANGE[difficulty],
  };
  const regularPlayers: Record<Color, PlayerInfo> = {
    w: getPlayerInfo("w", playerContext),
    b: getPlayerInfo("b", playerContext),
  };
  const multiplayerPlayerFor = (color: Color): PlayerInfo | null => {
    if (!multiplayerRoom) return null;
    const white = color === "w";
    const player = multiplayerRoom.host.color === (white ? "white" : "black")
      ? multiplayerRoom.host
      : multiplayerRoom.guest;
    return {
      name: player?.displayName ?? "Waiting for opponent",
      rating: multiplayerRoom.matchType === "rated" ? "Ranked" : "Casual",
      engine: false,
    };
  };
  const players: Record<Color, PlayerInfo> = {
    w: multiplayerPlayerFor("w") ?? regularPlayers.w,
    b: multiplayerPlayerFor("b") ?? regularPlayers.b,
  };

  const clocksEnabled = (computerMode && gameStarted) || Boolean(multiplayerPlaying);
  const showEvalBar = showEval && !puzzleMode.active;
  const isUnlimitedTime = multiplayerRoom && multiplayerRoom.status !== "waiting"
    ? multiplayerRoom.settings.initialTime === null
    : timeControl === "Unlimited";
  const multiplayerClockSeconds = (color: Color) => {
    if (!multiplayerRoom) return 0;
    const value = color === "w" ? multiplayerRoom.game.whiteTimeMs : multiplayerRoom.game.blackTimeMs;
    if (value === null) return 0;
    const isRunning = multiplayerPlaying && Boolean(multiplayerRoom.game.activeSince) && multiplayerRoom.game.turn === (color === "w" ? "white" : "black");
    return localClockRemainingMs(value, multiplayer.clockElapsedMs, isRunning, multiplayerRoom.status === "finished") / 1000;
  };
  const clockFor = (color: Color, seconds: number) =>
    getClockDisplay({
      enabled: clocksEnabled,
      unlimited: isUnlimitedTime,
      seconds: multiplayerPlaying ? multiplayerClockSeconds(color) : seconds,
    });
  const clocks: Record<Color, ClockDisplay> = {
    w: clockFor("w", computerClocks[0]),
    b: clockFor("b", computerClocks[1]),
  };

  const roomTimeControlLabel = multiplayerRoom && multiplayerRoom.settings.initialTime !== null
    ? `${multiplayerRoom.settings.initialTime / 60}+${multiplayerRoom.settings.increment}`
    : multiplayerRoom ? "Unlimited" : timeControl;
  const multiplayerDuration = multiplayerStartedAt === null
    ? 0
    : Math.max(0, Math.floor((multiplayer.now - multiplayerStartedAt) / 1000));
  const displayedDuration = multiplayerRoom && multiplayerRoom.status !== "waiting"
    ? formatClock(multiplayerDuration)
    : formatClock(gameDuration);

  const isToMove = (color: Color) =>
    turn === color && !effectiveGameOver && !isComputerGameOver &&
    (!multiplayerPlaying || Boolean(multiplayerRoom?.game.activeSince));
  const advantageFor = (color: Color) =>
    Math.max(color === "w" ? materialDifference : -materialDifference, 0);

  /* ── Opening, result and export ── */

  const recognizedOpening = findOpening(
    moves.slice(0, displayedMoveIndex + 1).map((move) => move.san),
  );
  const openingLabel = recognizedOpening
    ? `${recognizedOpening.eco}: ${recognizedOpening.name}`
    : [header.ECO, header.Opening].filter(Boolean).join(": ") || "Game moves";

  const computerOutcome = parseComputerResult(computerResult);

  const buildExportPgn = useCallback(
    () =>
      buildPgn({
        chess,
        event: multiplayerRoom
          ? `Friend Match ${multiplayerRoom.matchType === "rated" ? "Ranked" : "Casual"}`
          : computerMode ? "Play vs Computer" : "Casual Game",
        whiteName: players.w.name,
        blackName: players.b.name,
        result: getPgnResult(
          chess,
          computerOutcome,
          playerColor,
          computerColor,
        ),
        opening: findOpening(moves.map((move) => move.san)),
        timeControl: multiplayerRoom && multiplayerRoom.settings.initialTime !== null
          ? [multiplayerRoom.settings.initialTime, multiplayerRoom.settings.increment]
          : computerMode && !isUnlimitedTime ? TIME_CONTROLS[timeControl] : undefined,
        variationNodes,
        preferredChildren,
      }),
    [
      chess,
      computerMode,
      multiplayerRoom,
      players.w.name,
      players.b.name,
      computerOutcome,
      playerColor,
      computerColor,
      isUnlimitedTime,
      timeControl,
      findOpening,
      moves,
      variationNodes,
      preferredChildren,
    ],
  );

  useEffect(() => {
    localStartedAtRef.current = null;
    setGameOverDismissed(false);
  }, [gameSessionId]);

  useEffect(() => {
    if (
      !computerMode &&
      !multiplayer.active &&
      !isImported &&
      moves.length > 0 &&
      localStartedAtRef.current === null
    ) {
      localStartedAtRef.current = Date.now();
    }
  }, [computerMode, gameSessionId, isImported, moves.length, multiplayer.active]);

  const gameFinished = multiplayerRoom
    ? multiplayerFinished
    : computerMode
      ? gameStarted && isComputerGameOver
      : gameOver && moves.length > 0 && !isImported;

  const quickStartedSessionRef = useRef<string | null>(null);
  useEffect(() => {
    if (!gameFinished || puzzleMode.active || quickStartedSessionRef.current === gameSessionId) return;
    quickStartedSessionRef.current = gameSessionId;
    void analyzeQuick();
  }, [analyzeQuick, gameFinished, gameSessionId, puzzleMode.active]);

  const persistCompletedGame = useCallback(
    async (retry = false) => {
      if (!user || !gameFinished || multiplayer.active) return;
      const saveKey = `${user.uid}:${gameSessionId}`;
      if (retry) attemptedSavesRef.current.delete(saveKey);
      if (!claimGameSave(attemptedSavesRef.current, saveKey)) return;

      const pgnResult = getPgnResult(
        chess,
        computerOutcome,
        playerColor,
        computerColor,
      );
      if (pgnResult === "*") return;
      const userColor: SaveGameInput["userColor"] = computerMode
        ? playerColor === "w"
          ? "white"
          : "black"
        : "white";
      const won =
        userColor === "white" ? pgnResult === "1-0" : pgnResult === "0-1";
      const result: SaveGameInput["result"] =
        pgnResult === "1/2-1/2" ? "draw" : won ? "win" : "loss";
      const resultText = computerResult.toLowerCase();
      const termination: SaveGameInput["termination"] = resultText.includes(
        "resignation",
      )
        ? "resignation"
        : resultText.includes("time")
          ? "timeout"
          : resultText.includes("agreement")
            ? "draw_agreement"
            : chess.isCheckmate()
              ? "checkmate"
              : chess.isStalemate()
                ? "stalemate"
                : chess.isInsufficientMaterial()
                  ? "insufficient_material"
                  : chess.isThreefoldRepetition()
                    ? "threefold_repetition"
                    : chess.isDrawByFiftyMoves()
                      ? "fifty_move_rule"
                      : "other";

      const startedAt = computerMode ? null : localStartedAtRef.current;
      const duration = computerMode
        ? gameDuration
        : startedAt === null
          ? undefined
          : Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
      const input = {
        clientGameId: gameSessionId,
        whitePlayer: players.w.name,
        blackPlayer: players.b.name,
        userColor,
        gameMode: computerMode ? ("computer" as const) : ("local" as const),
        ...(computerMode && rated && user
          ? {
              rated: true,
              opponentProfileId: (
                {
                  Beginner: "beginner",
                  Easy: "easy",
                  Medium: "medium",
                  Hard: "hard",
                  Expert: "expert",
                  Master: "master",
                } as const
              )[difficulty],
            }
          : { rated: false }),
        result,
        termination,
        pgn: buildExportPgn(),
        ...(recognizedOpening ? { opening: recognizedOpening } : {}),
        ...(duration === undefined ? {} : { duration }),
        startingFen: initialFen,
      };

      setSaveStatus({ sessionId: gameSessionId, state: "saving" });
      try {
        const saved = await saveGame(user, input);
        setSaveStatus({
          sessionId: gameSessionId,
          state: "saved",
          gameId: saved.id,
          ratingSnapshot: saved.ratingSnapshot,
        });
      } catch (error) {
        setSaveStatus({
          sessionId: gameSessionId,
          state: "error",
          message:
            error instanceof Error ? error.message : "Game could not be saved.",
        });
      }
    },
    [
      user,
      gameFinished,
      multiplayer.active,
      gameSessionId,
      chess,
      computerOutcome,
      playerColor,
      computerColor,
      computerMode,
      rated,
      difficulty,
      computerResult,
      gameDuration,
      players.w.name,
      players.b.name,
      buildExportPgn,
      recognizedOpening,
      initialFen,
    ],
  );

  useEffect(() => {
    if (gameFinished && user) void persistCompletedGame();
  }, [gameFinished, user, persistCompletedGame]);

  useEffect(() => {
    const savedGameId = saveStatus?.sessionId === gameSessionId && saveStatus.state === 'saved'
      ? saveStatus.gameId
      : undefined;
    const completedAnalysis = analysis.result;
    if (!user || !savedGameId || !completedAnalysis) return;
    const key = `${savedGameId}:${completedAnalysis.stage}:${completedAnalysis.gameKey}`;
    if (persistedAnalysisRef.current.has(key)) return;
    persistedAnalysisRef.current.add(key);
    void saveGameAnalysis(user, savedGameId, completedAnalysis).catch(() => {
      // Analysis is a cache. Failed cache writes must not interrupt a result,
      // a saved game, or the user's ability to continue reviewing it.
      persistedAnalysisRef.current.delete(key);
    });
  }, [analysis.result, gameSessionId, saveStatus, user]);

  const retryGameSave = () => void persistCompletedGame(true);

  const closeGameOver = () => setGameOverDismissed(true);
  const reviewFinishedGame = () => {
    setGameOverDismissed(true);
    handleAnalyzeFinishedGame();
  };
  const startNewGame = () => {
    setGameOverDismissed(true);
    handleReset();
  };
  const rematchGame = () => {
    setGameOverDismissed(true);
    startComputerGame();
  };

  const openSavedGame = (game: SavedGame) => {
    if (multiplayer.active) {
      setGameHistoryOpen(false);
      multiplayer.setError("Finish or close the Friend Match before loading another game onto the main board.");
      return;
    }
    analysis.cancelAnalysis();
    computer.exitComputerGame();
    if (!loadPgn(game.pgn)) {
      setGameHistoryOpen(false);
      if (user) {
        void getGameAnalysis(user, game.id).then((saved) => {
          const restored = saved.full ?? saved.quick;
          if (restored) {
            analysis.restoreResult(restored);
            setAnalysisReviewIndex(useGameStore.getState().moves.length - 1);
          }
        }).catch(() => undefined);
      }
    }
  };

  const pgnIO = usePgnIO({
    loadPgn,
    cancelAnalysis: analysis.cancelAnalysis,
    buildExportPgn,
  });

  /* ── Actions ── */

  const handleAnalyzeGame = () => {
    setAnalysisReviewIndex(viewIndex);
    void analysis.analyzeGame();
  };

  const handleReset = () => {
    analysis.cancelAnalysis();
    prepareReset();
    resetGame();
  };

  const handleAnalyzeFinishedGame = () => {
    prepareAnalysis();
    handleAnalyzeGame();
  };

  const handlePrevious = () => {
    if (analysisReviewMode) {
      stepAnalysisBackward();
      return;
    }
    analysis.cancelAnalysis();
    previousMove();
  };

  const handleForward = () => {
    if (analysisReviewMode) {
      stepAnalysisForward();
      return;
    }
    analysis.cancelAnalysis();
    nextMove();
  };

  const handleMoveSelect = (index: number) => {
    if (analysisReviewMode) setAnalysisReviewIndex(index);
    else setViewIndex(index);
  };

  const canGoForward = analysisReviewMode
    ? displayedMoveIndex < moves.length - 1
    : currentChildren.length > 0;

  const selectForBoard = (square: Square) => {
    if (multiplayerPlaying && !multiplayerCanMove) return;
    selectSquare(square);
  };
  const moveForBoard = multiplayerPlaying ? multiplayer.submitMove : movePiece;

  const interaction = useBoardInteraction({
    chess: activeChess,
    displayChess,
    selectedSquare: activeSelectedSquare,
    legalMoves: activeLegalMoves,
    canHumanMove: activeCanMove,
    gameOver: puzzleMode.active ? puzzleMode.solved : effectiveGameOver,
    isAnalyzing: puzzleMode.active ? false : isAnalyzing,
    isThinking: puzzleMode.active ? false : analysis.isThinking,
    viewingHistory: puzzleMode.active ? puzzleMode.reviewing : viewingHistory,
    selectSquare: puzzleMode.active ? puzzleMode.selectSquare : selectForBoard,
    movePiece: puzzleMode.active ? puzzleMode.movePiece : moveForBoard,
    cancelAnalysis: analysis.cancelAnalysis,
  });

  /* ── Derived render values ── */

  // Deliberately recomputed on every render: chess.js mutates its board in
  // place, so memoising on the Chess object would serve stale coordinates.
  const pieces = getPiecesFromBoard(displayChess);
  const currentReviewMove = result?.moves[activePly] ?? null;

  const evalCp =
    whitePovEval?.scoreType === "cp" ? whitePovEval.scoreValue : null;
  const evalMate =
    whitePovEval?.scoreType === "mate" ? whitePovEval.scoreValue : null;

  const canResign = multiplayerPlaying
    ? Boolean(multiplayer.connected && multiplayer.currentSeat && multiplayerRoom?.connections[multiplayer.currentSeat].connected)
    : computerMode && gameStarted && !computerGameOver;
  const canOfferDraw = multiplayerPlaying ? canResign : canResign && !engineThinking;

  const closeFriendMatch = async () => {
    if (multiplayer.room?.status === "waiting" && multiplayer.isHost) {
      await multiplayer.abandonView();
    } else if (!multiplayer.room || ["cancelled", "expired"].includes(multiplayer.room.status)) {
      changeRoomId(null);
    }
    setFriendMatchOpen(false);
    if (!activeRoomId && window.location.pathname === "/play/friend") onNavigate?.("/");
  };

  const setupAnotherFriendMatch = () => {
    setActiveRoomId(null);
    setFriendMatchOpen(true);
    onNavigate?.("/play/friend");
  };

  const toggleFriendMatch = () => {
    if (friendMatchOpen) void closeFriendMatch();
    else {
      analysis.cancelAnalysis();
      pgnIO.closeImport();
      setSetupOpen(false);
      setFriendMatchOpen(true);
    }
  };

  const createFriendRoom = () => {
    const [seconds, increment] = TIME_CONTROLS[timeControl];
    const hostColor = colorChoice === "random"
      ? Math.random() < 0.5 ? "white" : "black"
      : colorChoice === "w" ? "white" : "black";
    void multiplayer.create({
      matchType: rated ? "rated" : "casual",
      initialTime: seconds === 0 ? null : seconds,
      increment,
      hostColor,
    });
  };

  const renderPlayer = (color: Color) => (
    <PlayerRow
      key={color}
      color={color}
      name={players[color].name}
      rating={players[color].rating}
      engine={players[color].engine}
      captured={capturedBy[color]}
      advantage={advantageFor(color)}
      winner={effectiveBarWinner === color}
    />
  );

  // Below lg the players and clocks sit directly above/below the board
  // (the right column that normally holds them is hidden there).
  const renderPlayerStrip = (color: Color) =>
    puzzleMode.active ? null : (
      <div className="flex items-center justify-between gap-3 pl-[var(--eval-w)] lg:hidden">
        <div className="min-w-0 flex-1">{renderPlayer(color)}</div>
        <div className="w-24 shrink-0 sm:w-28">
          <ClockBox
            text={clocks[color].text}
            running={!puzzleMode.active && isToMove(color)}
            low={clocks[color].low}
          />
        </div>
      </div>
    );

  const rootClassName = `${ROOT_CLASSES} ${
    showEvalBar ? "[--eval-w:2.25rem]" : "[--eval-w:0rem]"
  } ${friendMatchOpen ? "[--right-col:clamp(290px,24vw,380px)]" : ""}`;

  return (
    <div className={rootClassName}>
      {/* ── Left icon rail ── */}
      <PrimaryRail
        userName={userName}
        userEmail={userEmail}
        user={user}
        onSignOut={onSignOut}
        computerMode={computerMode}
        friendMatchOpen={friendMatchOpen}
        multiplayerActive={multiplayer.active}
        setupOpen={setupOpen}
        analysisBusy={analysis.busy}
        hasMoves={moves.length > 0}
        importOpen={pgnIO.importOpen}
        showEval={showEval}
        muted={muted}
        isFlipped={boardIsFlipped}
        onComputer={() =>
          puzzleMode.active
            ? undefined
            : computerMode
              ? exitComputerGame()
              : setSetupOpen((open) => !open)
        }
        canViewHistory={Boolean(user)}
        onViewHistory={() => setGameHistoryOpen(true)}
        onPlayWithFriend={toggleFriendMatch}
        onPuzzles={() => {
          if (puzzleMode.active) puzzleMode.exit();
          else puzzleMode.enter();
        }}
        onAnalyze={puzzleMode.active ? () => undefined : handleAnalyzeGame}
        onImport={() => {
          if (!puzzleMode.active) pgnIO.setImportOpen((open) => !open);
        }}
        onExport={() => {
          if (!puzzleMode.active) pgnIO.openExport();
        }}
        onToggleEval={() => setShowEval((value) => !value)}
        onToggleMute={toggleMute}
        onFlip={() => setIsFlipped((flipped) => !flipped)}
        onRestart={
          puzzleMode.active || multiplayer.active
            ? () => undefined
            : computerMode
              ? startComputerGame
              : handleReset
        }
      />

      <main className={`${MAIN_CLASSES} transition-[grid-template-columns] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]`}>
        {/* ── Left column: moves, controls, game info ── */}
        <aside
          id="left-sidebar"
          aria-label="Moves and game info"
          className="order-2 flex h-auto min-h-0 min-w-0 flex-col gap-3 overflow-visible lg:order-1"
        >
          {puzzleMode.active ? (
            <PuzzleIntroPanel mode={puzzleMode} />
          ) : setupOpen && !gameStarted ? (
            <SetupPanel
              colorChoice={colorChoice}
              difficulty={difficulty}
              rated={rated}
              authenticated={Boolean(user)}
              timeControl={timeControl}
              onColorChoiceChange={setColorChoice}
              onDifficultyChange={setDifficulty}
              onRatedChange={setRated}
              onTimeControlChange={setTimeControl}
              onClose={() => setSetupOpen(false)}
              onStart={startComputerGame}
            />
          ) : (
            <>
              <MoveList
                moves={moves}
                currentIndex={displayedMoveIndex}
                openingLabel={openingLabel}
                reviewMoves={result?.moves}
                listRef={moveListRef}
                onSelect={handleMoveSelect}
                variationNodes={variationNodes}
                onSelectVariation={selectVariation}
                allowBranching={!computerMode && !analysisReviewMode && !multiplayer.active}
              />

              <NavigationBar
                previous={{
                  label: "Previous move",
                  disabled: displayedMoveIndex < 0,
                  onClick: handlePrevious,
                  children: <Rewind size={26} />,
                }}
                offerDraw={{
                  label: multiplayerRoom?.game.drawOfferUid && multiplayerRoom.game.drawOfferUid !== user?.uid
                    ? "Accept draw"
                    : multiplayerRoom?.game.drawOfferUid === user?.uid ? "Cancel draw offer" : "Offer draw",
                  disabled: !canOfferDraw,
                  onClick: () => {
                    if (multiplayerPlaying) multiplayer.offerDraw(Boolean(multiplayerRoom?.game.drawOfferUid && multiplayerRoom.game.drawOfferUid !== user?.uid));
                    else void offerDraw();
                  },
                  children: (
                    <span className="text-2xl font-bold leading-none">½</span>
                  ),
                }}
                resign={{
                  label: "Resign",
                  disabled: !canResign,
                  onClick: multiplayerPlaying ? multiplayer.resign : resign,
                  children: <Flag size={24} />,
                }}
                forward={{
                  label: "Forward move",
                  disabled: !canGoForward,
                  onClick: handleForward,
                  children: <FastForward size={26} />,
                }}
                showGameActions={!analysisReviewMode}
              />

              <GameInfoPanel
                computerMode={computerMode}
                hasMoves={moves.length > 0}
                whiteName={players.w.name}
                whiteRating={players.w.rating}
                blackName={players.b.name}
                blackRating={players.b.rating}
                timeControl={roomTimeControlLabel}
                statusText={effectiveStatusText}
                openingName={
                  recognizedOpening?.name ?? header.Opening ?? undefined
                }
                openingEco={recognizedOpening?.eco ?? header.ECO ?? undefined}
                showOpening={Boolean(recognizedOpening || header.Opening)}
                engineThinking={engineThinking}
                engineMessage={engineMessage}
                plies={moves.length}
                duration={displayedDuration}
                engineError={engineError}
                viewingHistory={viewingHistory}
                onBackToLatest={
                  analysisReviewMode ? jumpAnalysisToEnd : lastMoveInHistory
                }
                onRestart={startComputerGame}
                onExit={exitComputerGame}
              />
            </>
          )}
        </aside>

        {/* ── Center: (mobile player strips) + eval bar + board ── */}
        <section
          aria-label="Chess board"
          className={`order-1 flex min-h-max min-w-0 items-center justify-center transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] md:col-span-2 lg:order-2 lg:col-span-1 lg:min-h-0 ${friendMatchOpen ? "lg:translate-x-5" : "lg:translate-x-0"}`}
        >
          <div className="flex w-[calc(var(--board-size)+var(--eval-w))] max-w-full min-w-0 flex-col gap-2 lg:w-auto lg:gap-0">
            {renderPlayerStrip(topColor)}

            <div className="flex min-w-0 items-center justify-center gap-3">
              {showEvalBar && (
                <div className="h-[var(--board-size)] w-6 shrink-0">
                  <EvalBar
                    height="var(--board-size)"
                    evalCp={evalCp}
                    mate={evalMate}
                  />
                </div>
              )}

              <div className="aspect-square w-[var(--board-size)] max-w-full overflow-hidden rounded-lg shadow-[0_20px_50px_-15px_rgba(0,0,0,0.7)]">
                <ChessBoard
                  chess={displayChess}
                  displayFiles={displayFiles}
                  displayRanks={displayRanks}
                  pieces={pieces}
                  boardTheme={puzzleMode.active ? BOARD_THEME : undefined}
                  selectedSquare={activeSelectedSquare}
                  legalMoves={
                    puzzleMode.active ? activeLegalMoves : displayLegalMoves
                  }
                  lastMove={activeLastMove}
                  kingRoles={activeKingRoles}
                  gameOver={puzzleMode.active ? puzzleMode.solved : effectiveGameOver}
                  computerGameOver={
                    puzzleMode.active ? false : Boolean(multiplayerFinished) || isComputerGameOver
                  }
                  isAnalyzing={puzzleMode.active ? false : isAnalyzing}
                  viewingHistory={
                    puzzleMode.active ? puzzleMode.reviewing : viewingHistory
                  }
                  canHumanMove={activeCanMove}
                  currentReviewMove={
                    puzzleMode.active ? null : currentReviewMove
                  }
                  arrows={puzzleMode.active ? [] : bestMoveArrows}
                  dragPreview={interaction.dragPreview}
                  isCheckmate={
                    puzzleMode.active
                      ? puzzleMode.solved && displayChess.isCheckmate()
                      : isCheckmate
                  }
                  onSquareClick={interaction.onSquareClick}
                  onPieceClick={interaction.onPieceClick}
                  onPointerDown={interaction.handlePointerDown}
                  onPointerMove={interaction.handlePointerMove}
                  onPointerUp={interaction.handlePointerUp}
                  onPointerCancel={interaction.cancelPointer}
                />
              </div>
            </div>

            {renderPlayerStrip(bottomColor)}
          </div>
        </section>

        {/* ── Right column: clocks, players, analysis ── */}
        <div
          id="right-panel-stage"
          className={`order-3 relative min-w-0 overflow-hidden ${analysisPanelExpanded ? "min-h-[38rem]" : "min-h-24"} lg:order-3 lg:col-span-1 lg:h-full lg:min-h-0`}
        >
        <aside
          id="analysis-panel"
          aria-label="Analysis"
          aria-hidden={friendMatchOpen}
          inert={friendMatchOpen}
          className={`absolute inset-0 flex min-h-0 min-w-0 flex-col gap-3 transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${friendMatchOpen ? "translate-x-[115%] opacity-0 pointer-events-none" : "translate-x-0 opacity-100"}`}
        >
          {/* Desktop only: on smaller screens these live around the board. */}
          {!puzzleMode.active && (
            <div className="hidden shrink-0 flex-col gap-3 lg:flex">
              <ClockBox
                text={clocks[topColor].text}
                running={!puzzleMode.active && isToMove(topColor)}
                low={clocks[topColor].low}
              />
              <div className="shrink-0 divide-y divide-emerald-500/40 px-1">
                {renderPlayer(topColor)}
                {renderPlayer(bottomColor)}
              </div>
              <ClockBox
                text={clocks[bottomColor].text}
                running={!puzzleMode.active && isToMove(bottomColor)}
                low={clocks[bottomColor].low}
              />
            </div>
          )}

          {puzzleMode.active ? (
            <PuzzleSidePanel mode={puzzleMode} />
          ) : (
            <AnalysisPanel
              className={`${analysisPanelExpanded ? "h-[600px] shrink-0 lg:h-auto lg:flex-1" : "h-24 shrink-0 lg:flex-none"} lg:min-h-0`}
              analysis={analysis}
              activePly={activePly}
              expanded={analysisPanelExpanded}
              onToggleExpanded={() => setAnalysisPanelExpanded(value => !value)}
              ratingSnapshot={
                saveStatus?.sessionId === gameSessionId
                  ? saveStatus.ratingSnapshot
                  : undefined
              }
              onAnalyzeGame={handleAnalyzeGame}
              onSelectPly={(ply) => setAnalysisReviewIndex(ply)}
            />
          )}
        </aside>
        <div
          aria-hidden={!friendMatchOpen}
          inert={!friendMatchOpen}
          className={`absolute inset-0 z-10 transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${friendMatchOpen ? "translate-x-0 opacity-100" : "translate-x-[115%] opacity-0 pointer-events-none"}`}
        >
          {user && <FriendMatchPanel
            room={multiplayer.room}
            roomId={multiplayer.roomId}
            currentSeat={multiplayer.currentSeat}
            invitation={multiplayer.invitation}
            loading={multiplayer.loading}
            creating={multiplayer.creating}
            error={multiplayer.error}
            copied={multiplayer.copied}
            connected={multiplayer.connected}
            now={multiplayer.now}
            reconnectedDeadline={multiplayer.reconnectedDeadline}
            matchType={rated ? "rated" : "casual"}
            timeControl={timeControl}
            colorChoice={colorChoice}
            onMatchTypeChange={value => setRated(value === "rated")}
            onTimeControlChange={setTimeControl}
            onColorChoiceChange={setColorChoice}
            onCreate={createFriendRoom}
            onSetupAnother={setupAnotherFriendMatch}
            onJoinInvitation={value => { multiplayer.joinInvitation(value); }}
            onCopy={() => void multiplayer.copyInvitation()}
            onCancel={() => void multiplayer.cancelWaitingRoom()}
            onClose={() => void closeFriendMatch()}
          />}
        </div>
        </div>
      </main>

      {/* ── Overlays and modals ── */}
      <GameOverOverlay
        open={!puzzleMode.active && gameFinished && !gameOverDismissed}
        title={multiplayerFinished
          ? multiplayerWinnerColor === null ? "Draw!" : multiplayerRoom?.result?.winnerUid === user?.uid ? "You Won!" : "You Lost!"
          : getCelebrationTitle({
              computerMode,
              outcome: computerOutcome,
              result: getPgnResult(chess, computerOutcome, playerColor, computerColor),
              playerColor,
              winnerColor: effectiveWinnerColor,
            })}
        reason={getTerminationReason(chess, computerResult || effectiveStatusText)}
        moveCount={Math.ceil(moves.length / 2)}
        duration={displayedDuration}
        ratingSnapshot={
          computerMode &&
          user &&
          rated &&
          saveStatus?.sessionId === gameSessionId
            ? saveStatus.ratingSnapshot
            : undefined
        }
        ratingPending={
          !!computerMode &&
          !!user &&
          !!rated &&
          (saveStatus?.sessionId !== gameSessionId ||
            saveStatus.state === "saving")
        }
        ratingError={
          computerMode &&
          user &&
          rated &&
          saveStatus?.sessionId === gameSessionId &&
          saveStatus.state === "error"
            ? (saveStatus.message ??
              "The game could not be saved, so no rating change is confirmed.")
            : computerMode &&
                user &&
                rated &&
                saveStatus?.sessionId === gameSessionId &&
                saveStatus.state === "saved" &&
                !saveStatus.ratingSnapshot
              ? "The game was saved without a Computer ELO result."
              : null
        }
        stats={getCelebrationStats(
          analysis.result?.whiteReport,
          analysis.result?.blackReport,
        )}
        quickStatus={!gameFinished ? 'idle' : quickStatus === 'idle' ? 'pending' : quickStatus}
        quickProgress={analysis.progress}
        quickError={quickError}
        quickStage={result?.stage ?? 'quick'}
        quickPartial={result?.isPartial ?? false}
        analyzedPlies={result?.analyzedPlies}
        totalPlies={result?.totalPlies}
        onRetryQuick={() => void analysis.retryQuick()}
        showRematch={computerMode}
        onClose={closeGameOver}
        onReview={reviewFinishedGame}
        onNewGame={multiplayerFinished
          ? () => { setGameOverDismissed(true); setFriendMatchOpen(true); }
          : startNewGame}
        onRematch={rematchGame}
        onRetrySave={retryGameSave}
      />

      {user && saveStatus?.sessionId === gameSessionId && (
        <div
          className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 right-4 z-30 rounded-xl border border-white/10 bg-[#242424]/95 px-4 py-3 text-sm shadow-xl sm:left-auto sm:max-w-sm"
          role="status"
          aria-live="polite"
        >
          {saveStatus.state === "saving" && (
            <span className="text-stone-300">Saving completed game…</span>
          )}
          {saveStatus.state === "saved" && (
            <span className="text-emerald-300">
              Game saved to your history.
            </span>
          )}
          {saveStatus.state === "error" && (
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0 text-rose-200">
                Game was not saved. {saveStatus.message}
              </span>
              <button
                type="button"
                onClick={retryGameSave}
                className="shrink-0 rounded-lg bg-white/10 px-2.5 py-1.5 font-medium text-white hover:bg-white/15"
              >
                Retry
              </button>
            </div>
          )}
        </div>
      )}

      <GameHistoryPanel
        open={gameHistoryOpen}
        user={user}
        onClose={() => setGameHistoryOpen(false)}
        onReplay={openSavedGame}
      />

      <PromotionPicker
        request={interaction.promotionRequest}
        turn={activeChess.turn()}
        onPromote={interaction.promote}
        onCancel={() => interaction.setPromotionRequest(null)}
      />

      <PgnImportModal
        open={pgnIO.importOpen}
        value={pgnIO.importText}
        error={pgnIO.importError}
        onChange={pgnIO.setImportText}
        onClose={pgnIO.closeImport}
        onSubmit={pgnIO.submitImport}
      />
      <PgnExportModal
        open={pgnIO.exportOpen}
        moveCount={moves.length}
        value={pgnIO.exportText}
        message={pgnIO.exportMessage}
        onClose={pgnIO.closeExport}
        onCopy={pgnIO.copyExport}
        onDownload={pgnIO.downloadExport}
      />
    </div>
  );
}
