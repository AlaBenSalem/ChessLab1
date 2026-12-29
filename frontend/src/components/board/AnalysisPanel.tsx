import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Activity,
  BookOpen,
  ChartNoAxesColumnIncreasing,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Cpu,
  FlagTriangleRight,
  Lightbulb,
  ListChecks,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { GameAnalysis, GameAnalysisResult } from "../../hooks/useGameAnalysis";
import { TactileButton } from "../ui/TactileButton";
import { AccuracyComparison, MoveClassificationSummary } from "./MoveClassificationSummary";
import type { SavedGame } from "../../lib/gamesApi";
import { EvaluationGraph } from "./EvaluationGraph";

type ReviewTab = "summary" | "moves" | "moments" | "insights";

interface Props {
  analysis: GameAnalysis;
  activePly: number;
  ratingSnapshot?: SavedGame["ratingSnapshot"];
  onAnalyzeGame: () => void;
  onSelectPly: (ply: number) => void;
  expanded: boolean;
  onToggleExpanded: () => void;
  className?: string;
}

const TABS: { id: ReviewTab; label: string; accessibleLabel: string; Icon: typeof Activity }[] = [
  { id: "summary", label: "Summary", accessibleLabel: "Summary", Icon: ChartNoAxesColumnIncreasing },
  { id: "moves", label: "Moves", accessibleLabel: "Move Analysis", Icon: ListChecks },
  { id: "moments", label: "Moments", accessibleLabel: "Key Moments", Icon: FlagTriangleRight },
  { id: "insights", label: "Insights", accessibleLabel: "Insights", Icon: Lightbulb },
];

function Spinner() {
  return <span aria-hidden="true" className="inline-block h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-white/30 border-t-white motion-reduce:animate-pulse" />;
}

export function AnalysisPanel({
  analysis,
  activePly,
  ratingSnapshot,
  onAnalyzeGame,
  onSelectPly,
  expanded,
  onToggleExpanded,
  className = "",
}: Props) {
  const {
    isThinking,
    isAnalyzing,
    activeStage,
    progress,
    busy,
    result,
    analyzePosition,
    cancelAnalysis,
    error,
  } = analysis;
  const reduceMotion = useReducedMotion();
  const [tab, setTab] = useState<ReviewTab>("summary");
  const percent = Math.round(Math.min(100, Math.max(0, progress)));
  const fullResult = !isAnalyzing && result?.stage === "full" ? result : null;
  const quickResult = !isAnalyzing && result?.stage === "quick" ? result : null;
  const activeMove = fullResult?.moves.find((move) => move.ply === activePly);
  const completedReview = fullResult !== null;

  useEffect(() => {
    if (!completedReview && tab !== "summary") setTab("summary");
  }, [completedReview, tab]);

  return (
    <section
      aria-labelledby="game-review-heading"
      aria-busy={busy}
      className={["box-border flex min-h-0 w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#211f1d] shadow-[0_18px_45px_-22px_rgba(0,0,0,.9)]", className].join(" ")}
    >
      <header className="z-20 shrink-0 border-b border-white/[0.07] bg-[#211f1d] px-3 py-2.5 sm:px-4 sm:py-3">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <h2 id="game-review-heading" className="flex min-w-0 items-center gap-2 text-sm font-extrabold tracking-wide text-stone-100 sm:text-base">
            <Activity size={17} className="shrink-0 text-[#8cc34a]" aria-hidden="true" />
            <span className="truncate">Game Review</span>
          </h2>
          <button
            type="button"
            onClick={onToggleExpanded}
            aria-expanded={expanded}
            aria-controls="game-review-content"
            aria-label={expanded ? "Collapse game review" : "Expand game review"}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-stone-300 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8cc34a] motion-reduce:transition-none"
          >
            {expanded ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
          </button>
        </div>
      </header>

      {expanded && (
        <div id="game-review-content" className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {fullResult ? (
            <>
              <nav aria-label="Game review sections" role="tablist" className="grid shrink-0 grid-cols-4 border-b border-white/[0.07] bg-[#211f1d] px-1.5 sm:px-3">
                {TABS.map(({ id, label, accessibleLabel, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    id={`game-review-tab-${id}`}
                    aria-label={accessibleLabel}
                    aria-selected={tab === id}
                    aria-controls="game-review-tabpanel"
                    title={accessibleLabel}
                    onClick={() => setTab(id)}
                    className={`relative flex min-h-11 min-w-0 items-center justify-center gap-1 px-1 text-[9px] font-semibold transition-colors focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#8cc34a] sm:gap-1.5 sm:px-2 sm:text-[11px] motion-reduce:transition-none ${tab === id ? "text-stone-100" : "text-stone-500 hover:text-stone-200"}`}
                  >
                    <Icon size={13} strokeWidth={2} className="shrink-0" />
                    <span className="min-w-0 truncate">{label}</span>
                    {tab === id && <motion.span layoutId="review-tab-indicator" className="absolute inset-x-1 bottom-0 h-0.5 rounded-full bg-[#8cc34a] sm:inset-x-3" transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 38 }} />}
                  </button>
                ))}
              </nav>

              <div id="game-review-tabpanel" role="tabpanel" aria-labelledby={`game-review-tab-${tab}`} className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain p-3 pb-5 sm:p-4 sm:pb-6">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={tab}
                    initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduceMotion ? undefined : { opacity: 0, y: -2 }}
                    transition={reduceMotion ? { duration: 0 } : { duration: 0.14 }}
                    className="min-w-0"
                  >
                    {tab === "summary" && <SummaryView result={fullResult} ratingSnapshot={ratingSnapshot} activePly={activePly} onSelectPly={onSelectPly} />}
                    {tab === "moves" && <MoveAnalysisView result={fullResult} activePly={activePly} activeMove={activeMove} onSelectPly={onSelectPly} />}
                    {tab === "moments" && <KeyMomentsView result={fullResult} onSelectPly={onSelectPly} />}
                    {tab === "insights" && <InsightsView result={fullResult} />}
                  </motion.div>
                </AnimatePresence>
              </div>

            </>
          ) : (
            <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain p-3 pb-5 sm:p-4 sm:pb-6">
              <div className="space-y-3">
                {quickResult && (
                  <>
                    <p className="text-center text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                      Quick estimate{quickResult.isPartial ? ` · ${quickResult.analyzedPlies}/${quickResult.totalPlies} plies` : ""}
                    </p>
                    <AccuracyComparison white={quickResult.whiteReport} black={quickResult.blackReport} />
                    <MoveClassificationSummary white={quickResult.whiteReport} black={quickResult.blackReport} />
                  </>
                )}
                {ratingSnapshot && <RatingChange snapshot={ratingSnapshot} />}
                {!completedReview && <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <TactileButton onClick={onAnalyzeGame} disabled={busy && activeStage === "full"} className="min-h-11 w-full py-3 text-sm">
                    {isAnalyzing && activeStage === "full" ? <><Spinner /> Game Review ({percent}%)</> : isAnalyzing && activeStage === "quick" ? <>Open Full Review</> : <><Activity size={18} /> Game Review</>}
                  </TactileButton>
                  <TactileButton variant="blue" onClick={() => void analyzePosition()} disabled={busy} className="min-h-11 w-full py-3 text-sm">
                    {isThinking ? <><Spinner /> Thinking…</> : <><Cpu size={18} /> Hint</>}
                  </TactileButton>
                </div>}
                {isAnalyzing && <div className="h-1.5 overflow-hidden rounded-full bg-black/40" role="progressbar" aria-label="Game review progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
                  <motion.div className="h-full w-full origin-left bg-gradient-to-r from-[#76a83b] to-[#a2d35d]" initial={false} animate={{ scaleX: percent / 100 }} transition={reduceMotion ? { duration: 0 } : { duration: 0.3, ease: "easeOut" }} />
                </div>}
                {isAnalyzing && <button type="button" onClick={() => cancelAnalysis()} className="min-h-10 w-full rounded-md px-3 text-xs text-stone-400 underline hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#8cc34a]">Cancel review</button>}
                {error && <p role="alert" className="break-words text-sm text-red-300">{error}</p>}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function SummaryView({ result, ratingSnapshot, activePly, onSelectPly }: {
  result: GameAnalysisResult;
  ratingSnapshot?: SavedGame["ratingSnapshot"];
  activePly: number;
  onSelectPly: (ply: number) => void;
}) {
  return <div className="space-y-3">
    <AccuracyComparison white={result.whiteReport} black={result.blackReport} />
    <MoveClassificationSummary white={result.whiteReport} black={result.blackReport} />
    <EvaluationGraph result={result} activePly={activePly} onSelectPly={onSelectPly} />
    {ratingSnapshot && <RatingChange snapshot={ratingSnapshot} />}
    {result.isPartial && <p className="rounded-lg border border-amber-300/15 bg-amber-300/[0.05] px-3 py-2 text-xs text-amber-100/80">This review covers {result.analyzedPlies} of {result.totalPlies} plies.</p>}
  </div>;
}

function MoveAnalysisView({ result, activePly, activeMove, onSelectPly }: { result: GameAnalysisResult; activePly: number; activeMove?: GameAnalysisResult["moves"][number]; onSelectPly: (ply: number) => void }) {
  return <div className="space-y-3">
    <EvaluationGraph result={result} activePly={activePly} onSelectPly={onSelectPly} />
    {activeMove ? <SelectedMove move={activeMove} /> : <p className="rounded-xl border border-white/[0.08] bg-[#292825] p-3 text-xs text-stone-400">Select a graph point to inspect that position.</p>}
  </div>;
}

function SelectedMove({ move }: { move: GameAnalysisResult["moves"][number] }) {
  return <div className="rounded-xl border border-white/[0.08] bg-[#292825] p-3">
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <span className="shrink-0 rounded-md border px-2 py-1 text-[10px] font-bold uppercase tracking-wide" style={{ borderColor: `${classificationColor(move.classification)}55`, color: classificationColor(move.classification), backgroundColor: `${classificationColor(move.classification)}12` }}>{move.classification}</span>
      <span className="text-sm font-bold text-stone-100">{move.moveNumber}{move.color === "w" ? "." : "…"} {move.san}</span>
      <span className="ml-auto text-[10px] tabular-nums text-stone-400">{move.accuracy.toFixed(1)}% accuracy</span>
    </div>
    <p className="mt-2 break-words text-xs leading-5 text-stone-300">{move.explanation}</p>
    {move.bestMoveSan && <p className="mt-1.5 break-words text-xs text-stone-400">Best continuation: <strong className="text-stone-200">{move.bestMoveSan}</strong></p>}
  </div>;
}

function KeyMomentsView({ result, onSelectPly }: { result: GameAnalysisResult; onSelectPly: (ply: number) => void }) {
  const moments = result.criticalMoments.map((ply) => result.moves.find((move) => move.ply === ply)).filter((move): move is GameAnalysisResult["moves"][number] => Boolean(move));
  return <section aria-labelledby="key-moments-heading" className="min-w-0 space-y-2">
    <div className="mb-3 flex items-center justify-between gap-2">
      <div><h3 id="key-moments-heading" className="text-sm font-bold text-stone-100">Key moments</h3><p className="mt-0.5 text-[11px] text-stone-500">Moves with a notable evaluation swing or missed chance.</p></div>
      <span className="rounded-full border border-white/[0.08] px-2 py-1 text-[10px] tabular-nums text-stone-400">{moments.length}</span>
    </div>
    {moments.length ? moments.map((move) => <button key={move.ply} type="button" onClick={() => onSelectPly(move.ply)} className="group flex w-full min-w-0 items-start gap-3 rounded-xl border border-white/[0.07] bg-[#292825] p-3 text-left transition-colors hover:border-[#8cc34a]/30 hover:bg-white/[0.04] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#8cc34a] motion-reduce:transition-none">
      <span className="mt-0.5 shrink-0 rounded-md border px-2 py-1 text-[10px] font-bold uppercase" style={{ borderColor: `${classificationColor(move.classification)}55`, color: classificationColor(move.classification), backgroundColor: `${classificationColor(move.classification)}12` }}>{move.classification}</span>
      <span className="min-w-0 flex-1"><span className="block break-words text-xs font-bold text-stone-100">{move.moveNumber}{move.color === "w" ? "." : "…"} {move.san}</span><span className="mt-1 block break-words text-[11px] leading-4 text-stone-400">{move.explanation}</span></span>
      <ChevronRight size={15} className="mt-1 shrink-0 text-stone-600 transition-transform group-hover:translate-x-0.5 group-hover:text-[#b6df81] motion-reduce:transition-none" />
    </button>) : <div className="rounded-xl border border-dashed border-white/[0.1] px-4 py-8 text-center"><FlagTriangleRight size={19} className="mx-auto text-stone-600" /><p className="mt-2 text-xs font-semibold text-stone-300">No critical moments found</p><p className="mt-1 text-[11px] text-stone-500">The analyzed moves stayed close to the expected score.</p></div>}
  </section>;
}

function InsightsView({ result }: { result: GameAnalysisResult }) {
  const errors = result.whiteReport.counts.inaccuracy + result.whiteReport.counts.mistake + result.whiteReport.counts.miss + result.whiteReport.counts.blunder
    + result.blackReport.counts.inaccuracy + result.blackReport.counts.mistake + result.blackReport.counts.miss + result.blackReport.counts.blunder;
  const avgLoss = (result.whiteReport.averageCentipawnLoss + result.blackReport.averageCentipawnLoss) / 2;
  const cards = [
    { label: "Critical moments", value: String(result.criticalMoments.length), detail: "Notable evaluation swings", Icon: FlagTriangleRight },
    { label: "Book moves", value: String(result.bookMoves), detail: "Recognized opening moves", Icon: BookOpen },
    { label: "Errors", value: String(errors), detail: "Inaccuracies through blunders", Icon: Activity },
    { label: "Average centipawn loss", value: `${Math.round(avgLoss)} cp`, detail: "Across both players", Icon: ChartNoAxesColumnIncreasing },
  ];
  return <section aria-labelledby="review-insights-heading" className="min-w-0">
    <h3 id="review-insights-heading" className="text-sm font-bold text-stone-100">Game insights</h3>
    {result.openingName && <p className="mt-2 flex min-w-0 items-center gap-2 rounded-lg border border-white/[0.07] bg-[#292825] px-3 py-2 text-xs text-stone-300"><BookOpen size={14} className="shrink-0 text-[#a5d36c]" /><span className="min-w-0 break-words">Opening: <strong className="text-stone-100">{result.openingName}</strong></span></p>}
    <div className="mt-3 grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
      {cards.map(({ label, value, detail, Icon }) => <article key={label} className="min-w-0 rounded-xl border border-white/[0.08] bg-[#292825] p-3">
        <div className="flex items-center gap-2 text-stone-500"><Icon size={14} /><h4 className="truncate text-[10px] font-semibold uppercase tracking-wider">{label}</h4></div>
        <p className="mt-2 text-2xl font-extrabold tabular-nums text-stone-100">{value}</p><p className="mt-0.5 text-[10px] text-stone-500">{detail}</p>
      </article>)}
    </div>
  </section>;
}

function RatingChange({ snapshot }: { snapshot: NonNullable<SavedGame["ratingSnapshot"]> }) {
  return <div className="rounded-xl border border-orange-300/15 bg-orange-400/[0.06] px-3 py-3 text-center">
    <p className="text-[10px] font-bold uppercase tracking-wider text-orange-200">Computer ELO</p>
    <p className="mt-1 flex flex-wrap items-baseline justify-center gap-x-2 text-2xl font-extrabold tabular-nums text-white"><span>{snapshot.playerRatingBefore}</span><span aria-hidden="true" className="text-stone-500">→</span><span>{snapshot.playerRatingAfter}</span></p>
    <p className={`text-xs font-semibold tabular-nums ${snapshot.ratingChange >= 0 ? "text-emerald-300" : "text-rose-300"}`}>{snapshot.ratingChange >= 0 ? "+" : ""}{snapshot.ratingChange}</p>
  </div>;
}

function classificationColor(classification: string): string {
  const colors: Record<string, string> = { brilliant: "#12b8ad", great: "#6e9fbe", best: "#82b64b", excellent: "#95bd55", good: "#91a984", book: "#a88764", forced: "#91a984", inaccuracy: "#f3bd36", mistake: "#e89032", miss: "#f06c62", blunder: "#c93636" };
  return colors[classification] ?? "#a8a29e";
}
