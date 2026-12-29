/** Shared class strings. Hex values come straight from the ChessLab palette. */

export const cx = (
  ...parts: Array<string | false | null | undefined>
): string => parts.filter(Boolean).join(" ");

export const PANEL =
  "rounded-[22px] border border-[#873FFF]/25 bg-[#171629] shadow-[0_28px_70px_-34px_rgba(0,0,0,0.95),inset_0_1px_0_rgba(196,181,253,0.07)]";

export const CARD = "rounded-2xl border border-[#873FFF]/15 bg-[#211F3B]/60";

export const SECTION_TITLE = "text-[15px] font-semibold text-[#F5F3FF]";

/**
 * Board colors. Each state looks different from the others:
 *  - lastMove:  pale gold on both the from and to squares
 *  - selected:  stronger orange (plus an outline) on the piece you picked up
 *  - legalMove: dark dot on empty squares, dark ring on captures
 *  - check:     red glow under the king (the one color outside the palette, because check means danger)
 * Green is no longer used for selection, so it only ever means "correct".
 *
 * Draw these as an overlay inside each square, above the square color and below the piece,
 * so the checkerboard and the piece colors stay clear.
 */
export const BOARD_THEME = {
  light: "#E7E2F5",
  dark: "#9993B5",
  lastMove: "rgba(255, 201, 0, 0.50)", // #ffc900
  selected: "rgba(255, 135, 0, 0.70)", // #ff8700
  legalMove: "rgba(0, 0, 0, 0.28)",
  check: "rgba(235, 40, 40, 0.85)",
} as const;
