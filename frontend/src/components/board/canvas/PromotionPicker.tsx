import type { PieceSymbol, Square } from "chess.js";

interface Props {
  request: { from: Square; to: Square } | null;
  turn: "w" | "b";
  onPromote: (from: Square, to: Square, piece: "q" | "r" | "b" | "n") => void;
  onCancel: () => void;
}

const promotionPieces = ["q", "r", "b", "n"] as const;
const pieceSrc = (color: "w" | "b", type: PieceSymbol) => `/pieces/${color}${type.toUpperCase()}.svg`;

export function PromotionPicker({ request, turn, onPromote, onCancel }: Props) {
  if (!request) return null;
  return <div className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-black/60 p-3"><section role="dialog" aria-modal="true" aria-labelledby="promotion-title" className="w-full max-w-sm rounded-xl bg-[#2a2a2a] p-3 shadow-2xl sm:p-4"><p id="promotion-title" className="mb-3 text-center text-[15px] font-semibold text-stone-200">Choose promotion</p><div className="flex justify-center gap-[clamp(0.125rem,1.5vw,0.5rem)]">{promotionPieces.map((piece) => <button key={piece} type="button" aria-label={`Promote to ${piece}`} onClick={() => { onPromote(request.from, request.to, piece); onCancel(); }} className="grid min-h-11 min-w-0 place-items-center rounded-lg bg-white/5 p-1.5 hover:bg-white/15 sm:p-2"><img className="h-[clamp(2.75rem,16vw,4rem)] w-[clamp(2.75rem,16vw,4rem)]" src={pieceSrc(turn, piece)} alt={piece} /></button>)}</div></section></div>;
}
