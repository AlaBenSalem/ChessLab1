import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import type { Move, Square } from 'chess.js';
import type { User } from 'firebase/auth';
import { playChessMoveSound, playSound, unlockAudio } from '../../lib/sounds';
import {
  fetchDailyPuzzle,
  fetchPuzzle,
  fetchPuzzleHistory,
  fetchPuzzleProgress,
  requestPuzzleHint,
  resetPuzzleAttempt,
  submitPuzzleMove,
  type Puzzle,
  type PuzzleAttempt,
  type PuzzleProgress,
} from '../../lib/puzzlesApi';
import './puzzle-ui.css';
import { PuzzleTrainingPanel } from './PuzzleTrainingPanel';

export function usePuzzleMode(user: User | null) {
  const [active, setActive] = useState(false);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [position, setPosition] = useState(() => new Chess());
  const [reviewPly, setReviewPly] = useState<number | null>(null);
  const [selected, setSelected] = useState<Square | null>(null);
  const [attemptId, setAttemptId] = useState(() => crypto.randomUUID());
  const [message, setMessage] = useState('Choose Puzzle Training to begin.');
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [daily, setDaily] = useState(false);
  const [difficulty, setDifficulty] = useState('all');
  const [progress, setProgress] = useState<PuzzleProgress | null>(null);
  const [progressError, setProgressError] = useState<string | null>(null);
  const [history, setHistory] = useState<PuzzleAttempt[]>([]);
  const puzzleHistory = useRef<Array<{ puzzle: Puzzle; daily: boolean }>>([]);
  const [previousCount, setPreviousCount] = useState(0);
  const startedAt = useRef(Date.now());
  const submissionToken = useRef<symbol | null>(null);
  const pendingSubmission = useRef<{ move: string; requestId: string } | null>(null);
  const loadInFlight = useRef(false);
  const generation = useRef(0);
  const hasServerAttempt = useRef(false);
  const playedSoundRequests = useRef(new Set<string>());
  const moveHistory = useMemo(() => position.history({ verbose: true }), [position]);
  const moveCount = moveHistory.length;

  const displayPosition = useMemo(() => {
    if (!puzzle || reviewPly === null || pending) return position;
    const reviewed = new Chess(puzzle.fen);
    for (const move of moveHistory.slice(0, reviewPly)) {
      reviewed.move({ from: move.from, to: move.to, promotion: move.promotion });
    }
    return reviewed;
  }, [moveHistory, pending, position, puzzle, reviewPly]);

  const refreshProgress = useCallback(async () => {
    if (!user || !active) return;
    const [progressResult, historyResult] = await Promise.all([
      fetchPuzzleProgress(user),
      fetchPuzzleHistory(user),
    ]);
    setProgress(progressResult.progress);
    setHistory(historyResult.attempts);
    setProgressError(null);
  }, [active, user]);

  const abandonAttempt = useCallback((activePuzzle: Puzzle | null, activeAttemptId: string, alreadySolved: boolean) => {
    if (!user || !activePuzzle || alreadySolved || !hasServerAttempt.current) return;
    void resetPuzzleAttempt(user, activePuzzle.puzzleId, activeAttemptId)
      .then(() => refreshProgress())
      .catch(() => undefined);
  }, [refreshProgress, user]);

  useEffect(() => {
    let cancelled = false;
    if (!user) {
      setProgress(null);
      setHistory([]);
      setProgressError(null);
      return;
    }
    if (!active) return;
    void Promise.all([fetchPuzzleProgress(user), fetchPuzzleHistory(user)])
      .then(([progressResult, historyResult]) => {
        if (cancelled) return;
        setProgress(progressResult.progress);
        setHistory(historyResult.attempts);
        setProgressError(null);
      })
      .catch((error: unknown) => {
        if (!cancelled) setProgressError(error instanceof Error ? error.message : 'Puzzle progress could not be loaded.');
      });
    return () => { cancelled = true; };
  }, [active, user]);

  const load = useCallback(async (asDaily = false) => {
    if (loadInFlight.current) return;
    loadInFlight.current = true;
    if (puzzle) {
      puzzleHistory.current = [...puzzleHistory.current.slice(-19), { puzzle, daily }];
      setPreviousCount(puzzleHistory.current.length);
      abandonAttempt(puzzle, attemptId, puzzle.dailySolved === true || message === 'Puzzle solved!');
    }
    const currentGeneration = ++generation.current;
    submissionToken.current = null;
    pendingSubmission.current = null;
    hasServerAttempt.current = false;
    playedSoundRequests.current.clear();
    setPending(false);
    setLoading(true);
    setPuzzle(null);
    setPosition(new Chess());
    setReviewPly(null);
    setMessage('Loading puzzle...');
    setSelected(null);
    setAttemptId(crypto.randomUUID());
    setHint(null);
    setDaily(asDaily);
    try {
      const next = asDaily
        ? await fetchDailyPuzzle(user ?? undefined)
        : await fetchPuzzle(user ?? undefined, difficulty);
      if (generation.current !== currentGeneration) return;
      setPuzzle(next);
      setPosition(new Chess(next.fen));
      startedAt.current = Date.now();
      setMessage(asDaily && next.dailySolved
        ? 'Daily puzzle already completed today.'
        : user ? 'Find the best move.' : 'Sign in to submit moves and save puzzle progress.');
    } catch (error) {
      if (generation.current === currentGeneration) {
        setMessage(error instanceof Error ? error.message : 'Puzzle unavailable.');
      }
    } finally {
      if (generation.current === currentGeneration) {
        loadInFlight.current = false;
        setLoading(false);
      }
    }
  }, [abandonAttempt, attemptId, daily, difficulty, message, puzzle, user]);

  const enter = useCallback(() => {
    setActive(true);
    void load(false);
  }, [load]);

  const exit = useCallback(() => {
    abandonAttempt(puzzle, attemptId, puzzle?.dailySolved === true || message === 'Puzzle solved!');
    generation.current++;
    loadInFlight.current = false;
    submissionToken.current = null;
    pendingSubmission.current = null;
    hasServerAttempt.current = false;
    setActive(false);
    setSelected(null);
    setReviewPly(null);
    setPending(false);
  }, [abandonAttempt, attemptId, message, puzzle]);

  const selectSquare = useCallback((square: Square) => {
    if (loading || pending || puzzle?.dailySolved) return;
    if (position.get(square)?.color === position.turn()) {
      if (selected !== square) playSound('select');
      setSelected(square);
    }
    else if (!selected) setSelected(null);
  }, [loading, pending, puzzle, position, selected]);

  const movePiece = useCallback((from: Square, to: Square, promotion: 'q' | 'r' | 'b' | 'n' = 'q') => {
    if (!user || !puzzle || loading || pending || submissionToken.current || puzzle.dailySolved) {
      if (!user) setMessage('Sign in to submit moves and save puzzle progress.');
      return false;
    }
    const trial = new Chess(position.fen());
    let move;
    try { move = trial.move({ from, to, promotion }); } catch { return false; }
    if (!move) return false;
    // The shared audio context must be unlocked by the user's gesture before
    // waiting on the server to validate the puzzle move.
    unlockAudio();

    const uci = move.from + move.to + (move.promotion ?? '');
    const retry = pendingSubmission.current?.move === uci ? pendingSubmission.current : null;
    const requestId = retry?.requestId ?? crypto.randomUUID();
    pendingSubmission.current = { move: uci, requestId };
    hasServerAttempt.current = true;
    const requestToken = Symbol('puzzle-move');
    const requestGeneration = generation.current;
    submissionToken.current = requestToken;
    setPending(true);
    setSelected(null);
    setReviewPly(null);
    // Move optimistically through the shared ChessBoard. If this legal move
    // is not in the solution, restoring the server position animates it back.
    setPosition(trial);
    setMessage('Checking move...');

    void submitPuzzleMove(
      user,
      puzzle.puzzleId,
      uci,
      attemptId,
      requestId,
      Math.floor((Date.now() - startedAt.current) / 1000),
    ).then(async (result) => {
      if (generation.current !== requestGeneration) return;
      pendingSubmission.current = null;
      const updated = new Chess(puzzle.fen);
      const previousMoveCount = position.history().length;
      const acceptedMoves: Array<{ move: Move; position: Chess; index: number }> = [];
      for (const [index, step] of result.attemptedMoves.entries()) {
        const playedMove = updated.move({
          from: step.slice(0, 2) as Square,
          to: step.slice(2, 4) as Square,
          promotion: step[4] as 'q' | 'r' | 'b' | 'n' | undefined,
        });
        acceptedMoves.push({ move: playedMove, position: new Chess(updated.fen()), index });
      }
      if (!playedSoundRequests.current.has(requestId)) {
        for (const { move: playedMove, position: afterMove, index } of acceptedMoves) {
          if (index >= previousMoveCount) playChessMoveSound(afterMove, playedMove);
        }
        if (!result.correct) playSound('select');
        else if (result.solved && !updated.isCheckmate()) playSound('start');
        playedSoundRequests.current.add(requestId);
      }
      setPosition(updated);
      setHint(null);
      if (!result.correct) setMessage('Not quite. Try again.');
      else setMessage(result.solved
        ? 'Puzzle solved!'
        : result.opponentMove ? 'Correct. Find the next move.' : 'Correct!');
      await refreshProgress().catch(() => undefined);
    }).catch((error: unknown) => {
      if (generation.current === requestGeneration) {
        setPosition(new Chess(position.fen()));
        setMessage(error instanceof Error ? error.message : 'Move could not be checked.');
      }
    }).finally(() => {
      if (submissionToken.current === requestToken) {
        submissionToken.current = null;
        setPending(false);
      }
    });
    return true;
  }, [user, puzzle, loading, pending, position, attemptId, refreshProgress]);

  const legalMoves = useMemo(
    () => selected ? position.moves({ square: selected, verbose: true }).map(move => move.to) : [],
    [position, selected],
  );

  const reset = () => {
    if (!puzzle || pending) return;
    abandonAttempt(puzzle, attemptId, puzzle.dailySolved === true || message === 'Puzzle solved!');
    generation.current++;
    hasServerAttempt.current = false;
    playedSoundRequests.current.clear();
    pendingSubmission.current = null;
    setPosition(new Chess(puzzle.fen));
    setReviewPly(null);
    setAttemptId(crypto.randomUUID());
    setSelected(null);
    setHint(null);
    setMessage('Puzzle reset. Find the best move.');
    startedAt.current = Date.now();
  };

  const previous = () => {
    if (loading || pending) return;
    const previousPuzzle = puzzleHistory.current.pop();
    setPreviousCount(puzzleHistory.current.length);
    if (!previousPuzzle) return;
    abandonAttempt(puzzle, attemptId, puzzle?.dailySolved === true || message === 'Puzzle solved!');
    generation.current++;
    hasServerAttempt.current = false;
    playedSoundRequests.current.clear();
    submissionToken.current = null;
    pendingSubmission.current = null;
    setPending(false);
    setPuzzle(previousPuzzle.puzzle);
    setPosition(new Chess(previousPuzzle.puzzle.fen));
    setReviewPly(null);
    setAttemptId(crypto.randomUUID());
    setSelected(null);
    setHint(null);
    setDaily(previousPuzzle.daily);
    setMessage(previousPuzzle.daily && previousPuzzle.puzzle.dailySolved
      ? 'Daily puzzle already completed today.'
      : 'Find the best move.');
    startedAt.current = Date.now();
  };

  const requestHint = async () => {
    if (!user || !puzzle) {
      setMessage('Sign in to use hints.');
      return;
    }
    try {
      hasServerAttempt.current = true;
      setHint(await requestPuzzleHint(user, puzzle.puzzleId, attemptId));
      await refreshProgress().catch(() => undefined);
    }
    catch { setMessage('Hint is unavailable.'); }
  };

  const reviewStep = reviewPly ?? moveCount;
  const previousMove = useCallback(() => {
    if (loading || pending || reviewStep === 0) return;
    setReviewPly(Math.max(0, reviewStep - 1));
    setSelected(null);
  }, [loading, pending, reviewStep]);
  const nextMove = useCallback(() => {
    if (loading || pending || reviewPly === null) return;
    const nextStep = reviewPly + 1;
    setReviewPly(nextStep >= moveCount ? null : nextStep);
    setSelected(null);
  }, [loading, moveCount, pending, reviewPly]);
  const firstMove = useCallback(() => {
    if (loading || pending || moveCount === 0) return;
    setReviewPly(0);
    setSelected(null);
  }, [loading, moveCount, pending]);
  const lastMove = useCallback(() => {
    if (loading || pending) return;
    setReviewPly(null);
    setSelected(null);
  }, [loading, pending]);

  return {
    active,
    enter,
    exit,
    puzzle,
    position,
    displayPosition,
    reviewing: reviewPly !== null,
    reviewStep,
    moveCount,
    canReviewPrevious: !loading && !pending && reviewStep > 0,
    canReviewNext: !loading && !pending && reviewPly !== null,
    previousMove,
    nextMove,
    firstMove,
    lastMove,
    selected,
    selectSquare,
    movePiece,
    legalMoves,
    message,
    loading,
    pending,
    hint,
    requestHint,
    reset,
    next: () => void load(false),
    daily: () => void load(true),
    previous,
    previousCount,
    dailyMode: daily,
    difficulty,
    setDifficulty,
    progress,
    progressError,
    history,
    solved: message === 'Puzzle solved!' || Boolean(puzzle?.dailySolved),
  };
}

export type PuzzleModeState = ReturnType<typeof usePuzzleMode>;

/**
 * Drop-in replacement for the old side panel: same name, same props.
 * The redesigned UI lives alongside this hook; every control there calls the
 * same handlers this hook already exposes.
 */
export function PuzzleSidePanel({ mode }: { mode: PuzzleModeState }) {
  if (!mode.active) return null;
  return <PuzzleTrainingPanel mode={mode} />;
}

export { PuzzleLayout } from './PuzzleLayout';
export { PuzzleIntroPanel } from './PuzzleIntroPanel';
export { PuzzleBoardFrame } from './PuzzleBoardFrame';
export { SidebarNavItem } from './SidebarNavItem';
export { BOARD_THEME } from './ui';
