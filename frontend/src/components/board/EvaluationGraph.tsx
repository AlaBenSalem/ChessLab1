import type { ChangeEvent, KeyboardEvent } from "react";
import type { EngineEvaluation } from "../../engine/StockfishEngine";
import type { GameAnalysisResult } from "../../hooks/useGameAnalysis";
import { toWhitePov } from "../../lib/accuracy";

const WIDTH = 600;
const HEIGHT = 164;
const PAD_X = 14;
const PAD_Y = 10;
const RANGE = 6;

export function graphScore(evaluation: EngineEvaluation, fen: string): number {
  const white = toWhitePov(evaluation, fen);
  if (white.scoreType === "mate") {
    if (white.scoreValue === 0) return Object.is(white.scoreValue, -0) ? -RANGE : RANGE;
    return Math.sign(white.scoreValue) * RANGE;
  }
  return Math.max(-RANGE, Math.min(RANGE, white.scoreValue / 100));
}

interface Props {
  result: GameAnalysisResult;
  activePly: number;
  onSelectPly: (ply: number) => void;
}

export function EvaluationGraph({ result, activePly, onSelectPly }: Props) {
  const source = result.moves;
  if (!source.length) return null;
  const values = [
    { ply: -1, fen: source[0]!.fenBefore, eval: source[0]!.evaluationBefore ?? source[0]!.evalBefore, classification: null as string | null },
    ...source.map(move => ({ ply: move.ply, fen: move.fenAfter, eval: move.evalAfter, classification: move.classification })),
  ].filter((point): point is typeof point & { eval: EngineEvaluation } => point.eval !== null);
  if (values.length < 2) return null;

  const xAt = (index: number) => PAD_X + index * ((WIDTH - PAD_X * 2) / (values.length - 1));
  const yAt = (score: number) => PAD_Y + ((RANGE - score) / (RANGE * 2)) * (HEIGHT - PAD_Y * 2);
  const points = values.map((point, index) => ({ ...point, score: graphScore(point.eval, point.fen), x: xAt(index), y: yAt(graphScore(point.eval, point.fen)) }));
  const path = points.map((point, index) => `${index ? "L" : "M"}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
  const zeroY = yAt(0);
  const areaPath = `${path} L${points.at(-1)!.x.toFixed(1)},${zeroY.toFixed(1)} L${points[0]!.x.toFixed(1)},${zeroY.toFixed(1)} Z`;
  const selectedIndex = Math.max(0, values.findIndex(point => point.ply === activePly));
  const selected = points[selectedIndex]!;
  const selectedMove = source.find(move => move.ply === activePly);
  const selectSliderPosition = (event: ChangeEvent<HTMLInputElement>) => {
    const point = values[Number(event.currentTarget.value)];
    if (point) onSelectPly(point.ply);
  };
  const scoreLabel = selected.eval.scoreType === "mate"
    ? (selected.score < 0 ? "−M" : "+M")
    : `${selected.score > 0 ? "+" : "−"}${Math.abs(selected.score).toFixed(1)}`;
  const moveLabel = selectedMove
    ? `Move ${selectedMove.moveNumber}${selectedMove.color === "w" ? "." : "..."} ${selectedMove.san} · ${selectedMove.classification}`
    : "Starting position";
  const step = Math.max(1, Math.round((values.length - 1) / 3));
  const labels = Array.from(new Set([0, step, step * 2, values.length - 1])).map(index => ({ index, x: points[index]!.x, label: index === 0 ? "1" : String(Math.ceil(index / 2)) }));

  return <section className="min-w-0 overflow-hidden rounded-xl border border-white/[0.08] bg-[#292825] p-3 sm:p-3.5" aria-label="Evaluation graph">
    <div className="mb-2 flex min-w-0 items-center justify-between gap-2">
      <h3 className="text-[10px] font-bold uppercase tracking-[0.12em] text-stone-400 sm:text-[11px]">Evaluation</h3>
      <span className="shrink-0 text-xs font-bold tabular-nums text-stone-200" aria-label={`Current evaluation ${scoreLabel}`}>{scoreLabel}</span>
    </div>
    <div className="overflow-hidden rounded-lg bg-[#1d1c1a]">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="block h-auto w-full" role="group" aria-label="Evaluation by move, always from White's perspective">
        <defs><linearGradient id="review-eval-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#82b64b" stopOpacity=".2" /><stop offset="100%" stopColor="#82b64b" stopOpacity=".025" /></linearGradient></defs>
        <rect x={PAD_X} y={PAD_Y} width={WIDTH - PAD_X * 2} height={HEIGHT - PAD_Y * 2} fill="#1d1c1a" />
        <line x1={PAD_X} x2={WIDTH - PAD_X} y1={zeroY} y2={zeroY} stroke="rgba(255,255,255,.2)" strokeDasharray="4 5" />
        <path d={areaPath} fill="url(#review-eval-area)" />
        <path d={path} fill="none" stroke="#82b64b" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        <line x1={selected.x} x2={selected.x} y1={PAD_Y} y2={HEIGHT - PAD_Y} stroke="rgba(255,255,255,.55)" strokeWidth="1.5" />
        {points.map((point, index) => {
          const isSelected = index === selectedIndex;
          const critical = ["miss", "mistake", "blunder"].includes(point.classification ?? "");
          const color = isSelected ? "#ee665b" : critical ? "#ee665b" : point.classification === "brilliant" ? "#20b8a8" : "#82b64b";
          const moveDescription = point.ply < 0 ? "Initial position" : `After ${source[point.ply]?.san ?? "move"}`;
          const scoreDescription = point.eval.scoreType === "mate"
            ? `mate ${Object.is(point.score, -RANGE) ? "against White" : "for White"}`
            : `${point.score >= 0 ? "+" : ""}${point.score.toFixed(1)} pawns for White`;
          const handleKey = (event: KeyboardEvent<SVGGElement>) => {
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelectPly(point.ply); }
          };
          return <g key={`${point.ply}-${index}`} role="button" tabIndex={0} aria-label={`${moveDescription}; ${scoreDescription}; go to this position`} onClick={() => onSelectPly(point.ply)} onKeyDown={handleKey} className="cursor-pointer outline-none">
            <circle cx={point.x} cy={point.y} r={isSelected ? 7 : critical ? 5.5 : 4} fill={color} stroke={isSelected ? "#fff" : "#1d1c1a"} strokeWidth={isSelected ? 2 : 1.5} />
            <circle cx={point.x} cy={point.y} r="12" fill="transparent" />
          </g>;
        })}
      </svg>
    </div>
    <input type="range" min={0} max={Math.max(0, values.length - 1)} value={selectedIndex} onChange={selectSliderPosition} aria-label="Navigate evaluation by move" aria-valuetext={activePly < 0 ? "Starting position" : `After move ${Math.ceil((activePly + 1) / 2)}`} className="mt-1 min-h-8 w-full cursor-pointer accent-[#82b64b] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#82b64b]" />
    <div className="relative h-4 text-[9px] tabular-nums text-stone-500" aria-hidden="true">
      {labels.map(({ index, x, label }) => <span key={index} className="absolute -translate-x-1/2" style={{ left: `${x / WIDTH * 100}%` }}>{label}</span>)}
    </div>
    <p className="truncate text-center text-[10px] font-semibold text-stone-200" aria-live="polite">{moveLabel}</p>
  </section>;
}
