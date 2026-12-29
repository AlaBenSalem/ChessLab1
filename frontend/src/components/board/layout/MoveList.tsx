import { useMemo, type RefObject } from "react";
import { Clock } from "lucide-react";
import type { AnalyzedMove } from "../../../hooks/useGameAnalysis";
import type { HistoryMove } from "../../../store/gameStore";
import type { VariationNode } from "../../../store/gameStore";
import type { MoveClass } from "../../../lib/moveClasses";
import { MoveBadge } from "../../badges/MoveBadge";
import { PANEL } from "../styles";

interface Props {
  moves: HistoryMove[];
  currentIndex: number;
  openingLabel: string;
  reviewMoves?: AnalyzedMove[];
  listRef: RefObject<HTMLDivElement | null>;
  onSelect: (ply: number) => void;
  variationNodes: Record<string, VariationNode>;
  onSelectVariation: (nodeId: string) => void;
  allowBranching: boolean;
}

export function MoveList({
  moves,
  currentIndex,
  openingLabel,
  reviewMoves,
  listRef,
  onSelect,
  variationNodes,
  onSelectVariation,
  allowBranching,
}: Props) {
  const pairs = useMemo(() => {
    const rows: { number: number; white: number; black: number | null }[] = [];
    for (let ply = 0; ply < moves.length; ply += 2)
      rows.push({
        number: ply / 2 + 1,
        white: ply,
        black: ply + 1 < moves.length ? ply + 1 : null,
      });
    return rows;
  }, [moves.length]);

  const renderMoveCell = (ply: number) => {
    const active = ply === currentIndex;
    const classification = reviewMoves?.[ply]?.classification as
      | MoveClass
      | undefined;
    return (
      <button
        type="button"
        data-active={active}
        onClick={() => onSelect(ply)}
        className={`flex h-9 min-w-0 items-center gap-2 overflow-hidden rounded-md px-2 text-left text-[15px] font-semibold transition-colors sm:h-10 sm:px-3 sm:text-[17px] ${active ? "bg-white/20 text-white" : "text-stone-200 hover:bg-white/10"}`}
      >
        <span className="truncate">{moves[ply].san}</span>
        {classification && <MoveBadge kind={classification} size="list" />}
      </button>
    );
  };

  const alternativesFor = (move: HistoryMove) => {
    const node = variationNodes[move.nodeId];
    if (!node) return [];
    const siblings = node.parentId
      ? (variationNodes[node.parentId]?.children ?? [])
      : Object.values(variationNodes)
          .filter((candidate) => candidate.parentId === null)
          .map((candidate) => candidate.id);
    return siblings
      .filter((id) => id !== move.nodeId)
      .map((id) => variationNodes[id])
      .filter(Boolean);
  };
  const renderAlternatives = (ply: number) => {
    const alternatives = allowBranching ? alternativesFor(moves[ply]) : [];
    if (!alternatives.length) return null;
    return (
      <div
        className="col-span-3 flex flex-wrap items-center gap-1 pb-1 pl-10 sm:pl-11"
        aria-label="Alternative moves"
      >
        <span className="mr-1 text-xs text-stone-500">Variations</span>
        {alternatives.map((node) => (
          <button
            key={node.id}
            type="button"
            onClick={() => onSelectVariation(node.id)}
            className="rounded bg-emerald-400/10 px-2 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-400/20"
          >
            {node.move.san}
          </button>
        ))}
      </div>
    );
  };
  const rootAlternatives = allowBranching
    ? Object.values(variationNodes).filter((node) => node.parentId === null)
    : [];
  return (
    <section
      className={`${PANEL} flex h-[280px] min-h-0 flex-col overflow-hidden sm:h-[360px] lg:h-auto lg:flex-1`}
    >
      <header className="flex shrink-0 items-center gap-2 border-b border-white/5 px-4 py-3 sm:py-3.5">
        <Clock size={18} className="shrink-0 text-stone-400" />
        <h2
          className="truncate text-[15px] font-bold text-stone-100"
          title={openingLabel}
        >
          {openingLabel}
        </h2>
      </header>
      <div
        ref={listRef}
        className="relative min-h-0 flex-1 overflow-y-auto px-2 py-2"
      >
        {pairs.length === 0 ? (
          <div className="px-3 py-6 text-center text-[15px] text-stone-500">
            {rootAlternatives.length ? (
              <>
                <p className="mb-3">Choose a saved opening move.</p>
                <div className="flex flex-wrap justify-center gap-2">
                  {rootAlternatives.map((node) => (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => onSelectVariation(node.id)}
                      className="rounded bg-emerald-400/10 px-3 py-2 font-semibold text-emerald-200 hover:bg-emerald-400/20"
                    >
                      {node.move.san}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              "Make a move or import a PGN to begin."
            )}
          </div>
        ) : (
          pairs.map((row) => (
            <div
              key={row.number}
              className={`grid grid-cols-[2.25rem_1fr_1fr] items-center rounded-md sm:grid-cols-[2.75rem_1fr_1fr] ${row.number % 2 === 0 ? "bg-white/[0.03]" : ""}`}
            >
              <span className="pl-2 text-[13px] font-semibold text-stone-500 sm:pl-3 sm:text-[15px]">
                {row.number}.
              </span>
              {renderMoveCell(row.white)}
              {row.black !== null ? renderMoveCell(row.black) : <span />}
              {renderAlternatives(row.white)}
              {row.black !== null && renderAlternatives(row.black)}
            </div>
          ))
        )}
      </div>
    </section>
  );
}
