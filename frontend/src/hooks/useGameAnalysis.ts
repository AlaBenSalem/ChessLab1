import { useCallback, useEffect, useRef, useState } from "react";
import { Chess } from "chess.js";
import type { Square } from "chess.js";
import { getStockfishEngine } from "../engine/engineManager";
import type { StockfishEngine } from "../engine/StockfishEngine";
import type { EngineEvaluation } from "../engine/StockfishEngine";
import {
  accuracyFromLoss,
  aggregateAccuracy,
  compareContinuations,
  expectedScore,
  toWhitePov,
  type AccuracySample,
} from "../lib/accuracy";
import {
  loadOpeningBook,
  isBookMove,
  getOpeningName,
} from "../lib/openingBook";
import {
  classifyMove,
  brilliantRejection,
  greatRejection,
  isMissMove,
  isPieceSacrifice,
  DEFAULT_RATING,
  materialSwingFromPrincipalVariation,
  withOfferedPieceCapture,
  REVIEW_THRESHOLDS,
  type Classification,
} from "../lib/classification";

export interface AnalyzedMove {
  moveNumber: number;
  ply: number;
  san: string;
  from: Square;
  to: Square;
  promotion?: string;
  color: "w" | "b";
  fenBefore: string;
  fenAfter: string;
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  evaluationBefore: EngineEvaluation | null;
  evaluationBestContinuation: EngineEvaluation | null;
  evaluationPlayedContinuation: EngineEvaluation | null;
  evalBefore: EngineEvaluation | null;
  evalAfter: EngineEvaluation | null;
  centipawnLoss: number | null;
  bestExpectedScore: number | null;
  playedExpectedScore: number | null;
  expectedScoreLoss: number;
  /** Kept for existing consumers; this is expected-score loss in 0..1. */
  loss: number;
  accuracy: number;
  classification: Classification;
  openingName: string | null;
  explanation: string;
  isForced: boolean;
  isBookMove: boolean;
  classificationDiagnostics?: {
    analysisDepth: number;
    secondBestExpectedPoints: number | null;
    bestNonSacrificeExpectedPoints: number | null;
    material: ReturnType<typeof materialSwingFromPrincipalVariation>;
    isPieceSacrifice: boolean;
    brilliantRejection: string | null;
    greatRejection: string | null;
  } | null;
}

export interface PlayerAccuracyReport {
  accuracy: number;
  totalMoves: number;
  counts: Record<Classification, number>;
  missedWins: number;
  averageCentipawnLoss: number;
}

export interface GameAnalysisResult {
  gameKey: string;
  stage: 'quick' | 'full';
  analyzedPlies: number;
  totalPlies: number;
  isPartial: boolean;
  moves: AnalyzedMove[];
  whiteAccuracy: number;
  blackAccuracy: number;
  bookMoves: number;
  whiteReport: PlayerAccuracyReport;
  blackReport: PlayerAccuracyReport;
  gameResult: string;
  openingName: string | null;
  criticalMoments: number[];
}

export interface GameAnalysis {
  evalResult: EngineEvaluation | null;
  isThinking: boolean;
  isAnalyzing: boolean;
  activeStage: 'quick' | 'full' | null;
  quickStatus: 'idle' | 'analyzing' | 'complete' | 'unavailable';
  quickError: string | null;
  progress: number;
  busy: boolean;
  error: string | null;
  gameSummary: {
    white: number;
    black: number;
    whiteMoves: number;
    blackMoves: number;
    bookMoves: number;
  } | null;
  result: GameAnalysisResult | null;
  analyzePosition: () => Promise<void>;
  analyzeGame: () => Promise<void>;
  analyzeQuick: () => Promise<void>;
  retryQuick: () => Promise<void>;
  cancelAnalysis: () => void;
  restoreResult: (value: GameAnalysisResult | null) => void;
}

export const QUICK_ANALYSIS_CONFIG = {
  version: 'quick-v1',
  depth: 7,
  nodes: 8_000,
  timeoutMs: 1_000,
  maxPlies: 36,
  timeBudgetMs: 9_000,
} as const;

export const FULL_ANALYSIS_CONFIG = {
  version: 'full-v3',
  depth: 14,
  nodes: 180_000,
  timeoutMs: 10_000,
} as const;

export const CRITICAL_ANALYSIS_CONFIG = {
  depth: 22,
  nodes: 1_000_000,
  timeoutMs: 30_000,
} as const;

const EMPTY_COUNTS = (): Record<Classification, number> => ({
  brilliant: 0,
  great: 0,
  best: 0,
  excellent: 0,
  good: 0,
  book: 0,
  inaccuracy: 0,
  miss: 0,
  mistake: 0,
  blunder: 0,
  forced: 0,
});

function moveFromUci(chess: Chess, uci: string | null) {
  if (!uci || uci.length < 4) return null;
  try {
    return chess.move({
      from: uci.slice(0, 2) as Square,
      to: uci.slice(2, 4) as Square,
      promotion: uci[4],
    });
  } catch {
    return null;
  }
}

function reportFor(
  color: "w" | "b",
  moves: AnalyzedMove[],
  accuracy: number,
): PlayerAccuracyReport {
  const playerMoves = moves.filter((move) => move.color === color);
  const counts = EMPTY_COUNTS();
  for (const move of playerMoves) counts[move.classification]++;
  const cpl = playerMoves
    .filter((move) => !move.isBookMove && !move.isForced)
    .map((move) => move.centipawnLoss)
    .filter((value): value is number => value !== null);
  return {
    accuracy,
    totalMoves: playerMoves.length,
    counts,
    missedWins: counts.miss,
    averageCentipawnLoss: cpl.length
      ? cpl.reduce((sum, value) => sum + value, 0) / cpl.length
      : 0,
  };
}

/** Deterministically derive every game statistic from the move records. */
export function buildGameAnalysisResult(
  moves: AnalyzedMove[],
  bookMoves: number,
  gameResult: string,
  gameKey: string,
  stage: 'quick' | 'full' = 'full',
  totalPlies = moves.length,
): GameAnalysisResult {
  const samples: AccuracySample[] = moves.flatMap((move) => {
    if (
      move.isBookMove ||
      move.isForced ||
      !move.evaluationBefore ||
      !move.evalAfter
    ) return [];
    return [{
      color: move.color,
      expectedBeforeWhite: expectedScore(toWhitePov(move.evaluationBefore, move.fenBefore), "w"),
      expectedAfterWhite: expectedScore(toWhitePov(move.evalAfter, move.fenAfter), "w"),
      accuracy: move.accuracy,
      isBook: false,
      isForced: false,
    }];
  });
  const whiteAccuracy = aggregateAccuracy(samples, "w");
  const blackAccuracy = aggregateAccuracy(samples, "b");
  return {
    moves,
    gameKey,
    stage,
    analyzedPlies: moves.length,
    totalPlies,
    isPartial: moves.length < totalPlies,
    whiteAccuracy,
    blackAccuracy,
    bookMoves,
    whiteReport: reportFor("w", moves, whiteAccuracy),
    blackReport: reportFor("b", moves, blackAccuracy),
    gameResult,
    openingName: moves.find((move) => move.openingName)?.openingName ?? null,
    criticalMoments: moves
      .filter((move) => move.expectedScoreLoss >= 0.1 || ["miss", "mistake", "blunder"].includes(move.classification))
      .map((move) => move.ply),
  };
}

export function useGameAnalysis(chess: Chess, displayFen: string): GameAnalysis {
  const [result, setResult] = useState<GameAnalysisResult | null>(null);
  const [progress, setProgress] = useState(0);
  const [isThinking, setIsThinking] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [activeStage, setActiveStage] = useState<'quick' | 'full' | null>(null);
  const [quickStatus, setQuickStatus] = useState<GameAnalysis['quickStatus']>('idle');
  const [quickError, setQuickError] = useState<string | null>(null);
  const [singleEval, setSingleEval] = useState<{
    fen: string;
    evaluation: EngineEvaluation;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const engineRef = useRef<StockfishEngine | null>(null);
  const evaluationCacheRef = useRef<Map<string, Map<string, EngineEvaluation>>>(new Map());
  const runIdRef = useRef(0);
  const activeStageRef = useRef<'quick' | 'full' | null>(null);

  const getEngine = () => {
    if (!engineRef.current) engineRef.current = getStockfishEngine();
    return engineRef.current;
  };

  const getFenCache = (fen: string) => {
    let cache = evaluationCacheRef.current.get(fen);
    if (cache) evaluationCacheRef.current.delete(fen);
    else cache = new Map<string, EngineEvaluation>();
    evaluationCacheRef.current.set(fen, cache);
    while (evaluationCacheRef.current.size > 512) {
      const oldest = evaluationCacheRef.current.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      evaluationCacheRef.current.delete(oldest);
    }
    return cache;
  };

  const cancelAnalysis = useCallback(() => {
    const wasQuick = activeStageRef.current === 'quick';
    runIdRef.current++;
    activeStageRef.current = null;
    engineRef.current?.cancelCurrent();
    setIsAnalyzing(false);
    setIsThinking(false);
    setActiveStage(null);
    if (wasQuick) setQuickStatus('idle');
  }, []);

  useEffect(() => () => {
    runIdRef.current++;
    engineRef.current?.cancelCurrent();
    engineRef.current = null;
  }, []);

  const currentHistory = chess.history({ verbose: true });
  const currentStartFen = chess.header().FEN ?? new Chess().fen();
  const currentGameKey = `${currentStartFen}|${currentHistory
    .map((move) => `${move.from}${move.to}${move.promotion ?? ""}`)
    .join(" ")}`;
  const currentResult = result?.gameKey === currentGameKey ? result : null;

  const analyzePosition = async () => {
    engineRef.current?.cancelCurrent();
    const runId = ++runIdRef.current;
    activeStageRef.current = null;
    setActiveStage(null);
    setError(null);
    setIsThinking(true);
    try {
      const engine = getEngine();
      await engine.init();
      if (runId !== runIdRef.current) return;
      const fenCache = getFenCache(displayFen);
      const cacheKey = "depth:15";
      const evaluation = fenCache.get(cacheKey) ?? await engine.evaluate(displayFen, 15);
      fenCache.set(cacheKey, evaluation);
      if (runId === runIdRef.current) setSingleEval({ fen: displayFen, evaluation });
    } catch (cause) {
      if (runId === runIdRef.current) {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    } finally {
      if (runId === runIdRef.current) setIsThinking(false);
    }
  };

  const runGameAnalysis = async (stage: 'quick' | 'full') => {
    if (stage === 'full' && activeStageRef.current === 'full') return;
    if (stage === 'full' && currentResult?.stage === 'full') return;
    if (stage === 'quick' && (activeStageRef.current === 'full' || currentResult?.stage === 'full')) return;
    engineRef.current?.cancelCurrent();
    const runId = ++runIdRef.current;
    activeStageRef.current = stage;
    setActiveStage(stage);
    const verboseMoves = chess.history({ verbose: true });
    if (!verboseMoves.length) {
      setError("Play or import a game before analyzing it.");
      activeStageRef.current = null;
      setActiveStage(null);
      return;
    }

    setError(null);
    if (stage === 'quick') setQuickError(null);
    setProgress(0);
    setResult(null);
    setIsAnalyzing(true);
    if (stage === 'quick') setQuickStatus('analyzing');
    const config = stage === 'quick' ? QUICK_ANALYSIS_CONFIG : FULL_ANALYSIS_CONFIG;
    const deadline = stage === 'quick' ? Date.now() + QUICK_ANALYSIS_CONFIG.timeBudgetMs : Number.POSITIVE_INFINITY;
    let engine: StockfishEngine | null = null;
    try {
      await loadOpeningBook();
      engine = getEngine();
      await engine.init();

      const startingFen = currentStartFen;
      const replay = new Chess(startingFen);
      const moves: AnalyzedMove[] = [];
      const search = async (fen: string, searchMove?: string, excludeMoves?: string[]) => {
        const fenCache = getFenCache(fen);
        const excludedKey = excludeMoves?.slice().sort().join(",") ?? "";
        const key = `${config.version}|nodes:${config.nodes}|${searchMove ?? "best"}|exclude:${excludedKey}`;
        const cached = fenCache.get(key);
        if (cached) return cached;
        const evaluation = await engine!.evaluate(fen, config.depth, {
          nodes: config.nodes,
          timeoutMs: stage === 'quick' ? QUICK_ANALYSIS_CONFIG.timeoutMs : FULL_ANALYSIS_CONFIG.timeoutMs,
          searchMove,
          excludeMoves,
        });
        fenCache.set(key, evaluation);
        return evaluation;
      };
      let bookMoves = 0;

      for (let index = 0; index < verboseMoves.length; index++) {
        if (runId !== runIdRef.current) throw new DOMException("Aborted", "AbortError");
        if (stage === 'quick' && (index >= QUICK_ANALYSIS_CONFIG.maxPlies || Date.now() >= deadline)) break;
        const played = verboseMoves[index];
        const fenBefore = replay.fen();
        const color = played.color;
        const legalMoves = replay.moves({ verbose: true });
        const forced = legalMoves.length === 1;
        const book = isBookMove(fenBefore, played.san);
        const openingName = getOpeningName(fenBefore);
        const playedUci = `${played.from}${played.to}${played.promotion ?? ""}`;
        let bestEval = await search(fenBefore);
        let bestSan = moveFromUci(new Chess(fenBefore), bestEval.bestMove)?.san ?? null;
        const base: AnalyzedMove = {
          moveNumber: Number.parseInt(fenBefore.split(" ")[5] ?? "1", 10) || 1,
          ply: index,
          san: played.san,
          from: played.from,
          to: played.to,
          promotion: played.promotion,
          color,
          fenBefore,
          fenAfter: "",
          bestMoveUci: bestEval.bestMove,
          bestMoveSan: bestSan,
          evaluationBefore: bestEval,
          evaluationBestContinuation: bestEval,
          evaluationPlayedContinuation: null,
          evalBefore: bestEval,
          evalAfter: null,
          centipawnLoss: null,
          bestExpectedScore: null,
          playedExpectedScore: null,
          expectedScoreLoss: 0,
          loss: 0,
          accuracy: 100,
          classification: book ? "book" : forced ? "forced" : "good",
          openingName,
          explanation: book
            ? `Recognized opening move${openingName ? ` in ${openingName}` : ""}.`
            : forced
              ? "Only one legal move was available."
              : "",
          isForced: forced,
          isBookMove: book,
          classificationDiagnostics: null,
        };

        if (book) {
          if (moves.length) moves[moves.length - 1].evalAfter = bestEval;
          bookMoves++;
          replay.move(played.san);
          base.fenAfter = replay.fen();
          moves.push(base);
          setProgress(Math.round(((index + 1) / verboseMoves.length) * 100));
          continue;
        }

        let playedEval = forced || bestEval.bestMove === playedUci
          ? bestEval
          : await search(fenBefore, playedUci);
        const opponentReply = verboseMoves[index + 1];
        const replyAfterOpponentCapture = verboseMoves[index + 2];
        const includeOfferedPiece = (swing: ReturnType<typeof materialSwingFromPrincipalVariation>) =>
          withOfferedPieceCapture(
            swing,
            opponentReply?.captured,
            Boolean(
              opponentReply?.captured &&
              replyAfterOpponentCapture?.captured &&
              replyAfterOpponentCapture.to === opponentReply.to
            ),
            opponentReply?.to === played.to,
          );
        const includeRecordedCapture = (
          swing: ReturnType<typeof materialSwingFromPrincipalVariation>,
        ) => {
          let accepted = swing;
          // If the recorded opponent actually takes the moved piece, analyze
          // that accepted offer as well as Stockfish's principal line. A sound
          // offer can be declined by the engine yet accepted in the game (for
          // example, Rxd4); equal exchanges still fail the material check.
          if (opponentReply?.captured && opponentReply.to === played.to) {
            const acceptedOfferLine = verboseMoves
              .slice(index, index + 9)
              .map(move => `${move.from}${move.to}${move.promotion ?? ""}`);
            const acceptedOffer = materialSwingFromPrincipalVariation(
              fenBefore,
              acceptedOfferLine,
              color,
            );
            if (acceptedOffer) accepted = acceptedOffer;
          }
          return includeOfferedPiece(accepted);
        };
        let material = includeRecordedCapture(materialSwingFromPrincipalVariation(
          fenBefore,
          playedEval.lines.find(line => line.move === playedUci)?.pv ?? [playedUci],
          color,
        ));
        let deepened = false;
        if (
          stage === 'full' &&
          !forced &&
          material &&
          isPieceSacrifice(material, DEFAULT_RATING)
        ) {
          const deepBest = await engine.evaluate(fenBefore, CRITICAL_ANALYSIS_CONFIG.depth, {
            nodes: CRITICAL_ANALYSIS_CONFIG.nodes,
            timeoutMs: CRITICAL_ANALYSIS_CONFIG.timeoutMs,
          });
          bestEval = deepBest;
          playedEval = deepBest.bestMove === playedUci
            ? deepBest
            : await engine.evaluate(fenBefore, CRITICAL_ANALYSIS_CONFIG.depth, {
                nodes: CRITICAL_ANALYSIS_CONFIG.nodes,
                timeoutMs: CRITICAL_ANALYSIS_CONFIG.timeoutMs,
                searchMove: playedUci,
              });
          material = includeRecordedCapture(materialSwingFromPrincipalVariation(
            fenBefore,
            playedEval.lines.find(line => line.move === playedUci)?.pv ?? [playedUci],
            color,
          ));
          deepened = true;
          bestSan = moveFromUci(new Chess(fenBefore), bestEval.bestMove)?.san ?? null;
        }
        if (moves.length) moves[moves.length - 1].evalAfter = bestEval;

        const whiteBestEval = toWhitePov(bestEval, fenBefore);
        const whitePlayedEval = toWhitePov(playedEval, fenBefore);
        const quality = compareContinuations(whiteBestEval, whitePlayedEval, color);
        const { bestExpectedScore: bestOutcome, playedExpectedScore: playedOutcome } = quality;
        const qualityLoss = quality.expectedScoreLoss;
        const cpLoss = quality.centipawnLoss;
        const accuracy = forced ? 100 : accuracyFromLoss(qualityLoss);
        const isBestMove = bestEval.bestMove === playedUci;
        const secondLine = bestEval.lines.find(line => line.move !== bestEval.bestMove);
        const toEvaluation = (line: typeof secondLine): EngineEvaluation | null => line
          ? {
              depth: line.depth,
              scoreType: line.mate === null ? "cp" : "mate",
              scoreValue: line.mate ?? line.cp,
              bestMove: line.move,
              lines: [],
            }
          : null;
        const secondLineEvaluation = toEvaluation(secondLine);
        let secondBestExpectedScore = secondLineEvaluation
          ? expectedScore(toWhitePov(secondLineEvaluation, fenBefore), color)
          : undefined;
        const searchDepth = deepened ? CRITICAL_ANALYSIS_CONFIG.depth : config.depth;
        const searchNodes = deepened ? CRITICAL_ANALYSIS_CONFIG.nodes : config.nodes;
        const searchTimeout = deepened
          ? CRITICAL_ANALYSIS_CONFIG.timeoutMs
          : stage === 'quick' ? QUICK_ANALYSIS_CONFIG.timeoutMs : FULL_ANALYSIS_CONFIG.timeoutMs;
        const materialFor = (evaluation: EngineEvaluation | null, move: string) =>
          evaluation
            ? materialSwingFromPrincipalVariation(
                fenBefore,
                evaluation.lines.find(line => line.move === move)?.pv ?? [move],
                color,
              )
            : null;
        let bestNonSacrificeExpectedScore =
          material && isPieceSacrifice(material, DEFAULT_RATING)
            ? undefined
            : bestOutcome;
        const excludedAlternativeMoves = new Set<string>([bestEval.bestMove]);
        if (secondLine && secondBestExpectedScore !== undefined) {
          const alternativeMaterial = materialFor(secondLineEvaluation, secondLine.move);
          if (alternativeMaterial && isPieceSacrifice(alternativeMaterial, DEFAULT_RATING)) {
            excludedAlternativeMoves.add(secondLine.move);
          } else {
            bestNonSacrificeExpectedScore = secondBestExpectedScore;
          }
        }
        if (
          stage === 'full' &&
          !forced &&
          isBestMove &&
          (secondBestExpectedScore === undefined || bestNonSacrificeExpectedScore === undefined)
        ) {
          for (
            let attempt = 0;
            attempt < 6 && excludedAlternativeMoves.size < legalMoves.length;
            attempt++
          ) {
            const alternative = await engine.evaluate(fenBefore, searchDepth, {
              nodes: searchNodes,
              timeoutMs: searchTimeout,
              excludeMoves: [...excludedAlternativeMoves],
            });
            if (attempt === 0 && secondBestExpectedScore === undefined) {
              secondBestExpectedScore = expectedScore(toWhitePov(alternative, fenBefore), color);
            }
            const alternativeMaterial = materialFor(alternative, alternative.bestMove);
            if (!alternativeMaterial || !isPieceSacrifice(alternativeMaterial, DEFAULT_RATING)) {
              bestNonSacrificeExpectedScore = expectedScore(toWhitePov(alternative, fenBefore), color);
              break;
            }
            excludedAlternativeMoves.add(alternative.bestMove);
          }
        }
        const previousMove = verboseMoves[index - 1];
        const previousAnalysis = moves[index - 1];
        const opponentLoss = previousAnalysis?.expectedScoreLoss ?? 0;
        const opponentBestEp = previousAnalysis?.bestExpectedScore !== null &&
          previousAnalysis?.bestExpectedScore !== undefined
          ? 1 - previousAnalysis.bestExpectedScore
          : undefined;
        const isRecapture = Boolean(played.captured && previousMove?.captured && previousMove.to === played.to);

        const bestMateForMover = whiteBestEval.scoreType === "mate"
          ? color === "w" ? whiteBestEval.scoreValue : -whiteBestEval.scoreValue
          : null;
        const playedMateForMover = whitePlayedEval.scoreType === "mate"
          ? color === "w" ? whitePlayedEval.scoreValue : -whitePlayedEval.scoreValue
          : null;
        const missedMate = bestMateForMover !== null && bestMateForMover > 0 &&
          (playedMateForMover === null || playedMateForMover <= 0);
        const isMiss = isMissMove({
          rating: DEFAULT_RATING,
          bestEp: bestOutcome,
          playedEp: playedOutcome,
          loss: qualityLoss,
          isBestMove,
          secondBestEp: secondBestExpectedScore,
          opponentLoss,
          isRecapture,
        });
        const bestLineMaterial = materialFor(bestEval, bestEval.bestMove);
        const brilliantAlternativeEp = bestLineMaterial &&
          isPieceSacrifice(bestLineMaterial, DEFAULT_RATING)
          ? bestNonSacrificeExpectedScore
          : bestOutcome;
        const brilliantSignals = {
          rating: DEFAULT_RATING,
          bestEp: bestOutcome,
          playedEp: playedOutcome,
          loss: qualityLoss,
          isBestMove: isBestMove || qualityLoss <= REVIEW_THRESHOLDS.excellent,
          secondBestEp: secondBestExpectedScore,
          alternativeEp: brilliantAlternativeEp,
          opponentLoss,
          isRecapture,
          material: material ?? undefined,
        };
        // Quick analysis uses fewer nodes and can be partial. Keep its special
        // labels conservative; the full review runs the same rules at higher
        // search strength.
        const brilliantGate = stage === 'full' && !forced
          ? brilliantRejection(brilliantSignals)
          : "not evaluated in quick analysis";
        const greatSignals = {
          ...brilliantSignals,
          isBestMove,
          opponentBestEp,
        };
        const greatGate = stage === 'full' && !forced
          ? greatRejection(greatSignals)
          : "not evaluated in quick analysis";
        const isBrilliant = stage === 'full' && !forced && brilliantGate === null;
        const isGreat = stage === 'full' && !forced && greatGate === null;
        const classification = forced ? "forced" : classifyMove({
          loss: qualityLoss,
          isBook: false,
          isBrilliant,
          isGreat,
          isBestMove: bestEval.bestMove === playedUci,
          isMiss,
        });

        replay.move(played.san);
        base.fenAfter = replay.fen();
        base.bestMoveUci = bestEval.bestMove;
        base.bestMoveSan = bestSan;
        base.evaluationBefore = bestEval;
        base.evaluationBestContinuation = bestEval;
        base.evaluationPlayedContinuation = playedEval;
        base.evalBefore = bestEval;
        base.evalAfter = null;
        base.centipawnLoss = cpLoss;
        base.bestExpectedScore = bestOutcome;
        base.playedExpectedScore = playedOutcome;
        base.expectedScoreLoss = qualityLoss;
        base.loss = qualityLoss;
        base.accuracy = accuracy;
        base.classification = classification;
        base.classificationDiagnostics = {
          analysisDepth: bestEval.depth,
          secondBestExpectedPoints: secondBestExpectedScore ?? null,
          bestNonSacrificeExpectedPoints: bestNonSacrificeExpectedScore ?? null,
          material,
          isPieceSacrifice: Boolean(material && isPieceSacrifice(material, DEFAULT_RATING)),
          brilliantRejection: brilliantGate,
          greatRejection: greatGate,
        };
        base.explanation = forced
          ? "Only one legal move was available."
          : isBrilliant
            ? "A sound material sacrifice was among Stockfish's best choices."
            : isGreat
              ? "A critical best move, clearly stronger than the next engine line."
            : bestEval.bestMove === playedUci
              ? "The played move matched Stockfish's top move."
              : isMiss
                ? missedMate
                  ? "A forced mating continuation was missed."
                  : "A winning opportunity was missed."
                : `The move gave up ${(qualityLoss * 100).toFixed(1)} expected-score points versus the best line.`;
        moves.push(base);
        setProgress(Math.round(((index + 1) / verboseMoves.length) * 100));
      }

      if (moves.length && (stage === 'full' || Date.now() < deadline)) {
        const finalEval: EngineEvaluation = replay.isCheckmate()
          ? {
              depth: 0,
              scoreType: "mate",
              scoreValue: 0,
              bestMove: "",
          lines: [],
            }
          : replay.isDraw() || replay.isStalemate()
            ? { depth: 0, scoreType: "cp", scoreValue: 0, bestMove: "", lines: [] }
            : await search(replay.fen());
        moves[moves.length - 1].evalAfter = finalEval;
      }

      if (runId === runIdRef.current) {
        const headers = chess.header();
        const gameResult = headers.Result && headers.Result !== "*"
          ? headers.Result
          : replay.isCheckmate()
            ? replay.turn() === "w" ? "0-1" : "1-0"
            : replay.isDraw() || replay.isStalemate()
              ? "1/2-1/2"
              : "*";
        setResult(buildGameAnalysisResult(moves, bookMoves, gameResult, currentGameKey, stage, verboseMoves.length));
        if (stage === 'quick') setQuickStatus('complete');
      } else if (stage === 'quick') {
        setQuickError('Quick analysis could not evaluate enough moves within its time budget.');
        setQuickStatus('unavailable');
      }
    } catch (cause) {
      if (runId === runIdRef.current && !(cause instanceof DOMException && cause.name === "AbortError")) {
        const message = cause instanceof Error ? cause.message : String(cause);
        if (stage === 'quick') {
          setQuickError(message);
          setQuickStatus('unavailable');
        } else setError(message);
      }
    } finally {
      if (runId === runIdRef.current) {
        setIsAnalyzing(false);
        setActiveStage(null);
        activeStageRef.current = null;
      }
    }
  };

  const analyzeQuick = () => runGameAnalysis('quick');
  const retryQuick = () => runGameAnalysis('quick');
  const analyzeGame = () => runGameAnalysis('full');
  const restoreResult = (value: GameAnalysisResult | null) => {
    cancelAnalysis();
    setResult(value);
    if (value) setQuickStatus('complete');
  };

  return {
    evalResult: singleEval?.fen === displayFen ? singleEval.evaluation : null,
    isThinking,
    isAnalyzing,
    activeStage,
    quickStatus,
    quickError,
    progress,
    busy: isThinking || isAnalyzing,
    error,
    gameSummary: currentResult
      ? {
          white: currentResult.whiteAccuracy,
          black: currentResult.blackAccuracy,
          whiteMoves: currentResult.whiteReport.totalMoves,
          blackMoves: currentResult.blackReport.totalMoves,
          bookMoves: currentResult.bookMoves,
        }
      : null,
    result: currentResult,
    analyzePosition,
    analyzeGame,
    analyzeQuick,
    retryQuick,
    cancelAnalysis,
    restoreResult,
  };
}
