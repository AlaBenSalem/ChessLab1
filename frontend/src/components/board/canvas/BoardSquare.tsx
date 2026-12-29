import { motion } from "framer-motion";
import type { Square } from "chess.js";
import { KING_HIGHLIGHT, SQUARE_SIZE, type KingRole } from "../helpers";

interface Props {
  square: Square;
  rank: string;
  file: string;
  row: number;
  column: number;
  isLight: boolean;
  isSelected: boolean;
  isLegalMove: boolean;
  isCapture: boolean;
  isLastMove: boolean;
  kingRole?: KingRole;
  disabled: boolean;
  theme?: { light: string; dark: string; selected: string; lastMove: string; legalMove: string; check?: string };
  onClick: () => void;
}

export function BoardSquare({ square, rank, file, row, column, isLight, isSelected, isLegalMove, isCapture, isLastMove, kingRole, disabled, theme, onClick }: Props) {
  const defaultColors = {
    light: "#efefef",
    dark: "#b8b8b8",
    selected: isLight ? "#c4e0a6" : "#86b86b",
    lastMove: isLight ? "#cfe3ee" : "#9cb6c6",
    legalMove: "rgba(0,0,0,0.2)",
  };
  const colors = theme ?? defaultColors;
  const backgroundColor = isSelected
    ? (theme?.selected ?? defaultColors.selected)
    : isLastMove
      ? (theme?.lastMove ?? defaultColors.lastMove)
      : isLight ? colors.light : colors.dark;

  return (
    <button
      type="button"
      role="gridcell"
      aria-label={square}
      data-square={square}
      disabled={disabled}
      onClick={onClick}
      className={`absolute h-[12.5%] w-[12.5%] transition-colors duration-[260ms] motion-reduce:transition-none ${disabled ? "cursor-default" : "cursor-pointer"} focus-visible:z-20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-emerald-500`}
      style={{ top: `${row * SQUARE_SIZE}%`, left: `${column * SQUARE_SIZE}%`, backgroundColor }}
    >
      {column === 0 && <span className={`absolute left-1 top-0.5 text-xs font-bold leading-none sm:text-sm ${isLight ? "text-[#9a9a9a]" : "text-[#f2f2f2]"}`}>{rank}</span>}
      {row === 7 && <span className={`absolute bottom-0.5 right-1 text-xs font-bold leading-none sm:text-sm ${isLight ? "text-[#9a9a9a]" : "text-[#f2f2f2]"}`}>{file}</span>}
      {kingRole && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }} className="pointer-events-none absolute inset-0" style={{ background: kingRole === "check" && theme?.check ? `radial-gradient(circle, ${theme.check} 0%, transparent 82%)` : KING_HIGHLIGHT[kingRole] }} />}
      {isLegalMove && <div className="pointer-events-none absolute inset-0 flex items-center justify-center">{isCapture ? <div className="h-[85%] w-[85%] rounded-full border-[4px] border-black/25" /> : <div className="h-[30%] w-[30%] rounded-full" style={{ backgroundColor: colors.legalMove }} />}</div>}
    </button>
  );
}
