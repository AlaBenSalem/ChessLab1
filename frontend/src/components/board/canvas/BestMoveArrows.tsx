import type { Square } from "chess.js";
import { FILES, RANKS } from "../../../types/chess";

export interface BestMoveArrow {
  from: Square;
  to: Square;
}

interface Props {
  arrows: BestMoveArrow[];
  displayFiles: readonly string[];
  displayRanks: readonly string[];
}

type Point = { x: number; y: number };

// The SVG viewBox is 800x800, so one square is 100 units.
const SQUARE = 100;

// Arrow look (tuned to match the reference screenshot).
const BEST_COLOR = "#35d04f"; // best move: green
const OTHER_COLOR = "#ffaa00"; // candidate moves: amber
const OPACITIES = [0.8, 0.6, 0.5]; // best move, then candidates
const START_OFFSET = 32; // arrow starts a bit away from the centre of the origin square
const BODY_WIDTH = 22;
const HEAD_LENGTH = 38;
const HEAD_HALF_WIDTH = 26;
const HEAD_OVERLAP = 2; // body tucks slightly under the head to avoid a seam

const unit = (a: Point, b: Point): Point => {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
};

const move = (p: Point, dir: Point, dist: number): Point => ({
  x: p.x + dir.x * dist,
  y: p.y + dir.y * dist,
});

const toPoints = (pts: Point[]) => pts.map((p) => `${p.x},${p.y}`).join(" ");

function buildArrow(from: Point, to: Point) {
  const filesApart = Math.round(Math.abs(to.x - from.x) / SQUARE);
  const ranksApart = Math.round(Math.abs(to.y - from.y) / SQUARE);
  const isKnightMove =
    (filesApart === 1 && ranksApart === 2) ||
    (filesApart === 2 && ranksApart === 1);

  // Knight moves bend: travel the long (2-square) leg first, then the short one.
  const bend: Point | null = isKnightMove
    ? ranksApart === 2
      ? { x: from.x, y: to.y }
      : { x: to.x, y: from.y }
    : null;

  const startDir = unit(from, bend ?? to);
  const endDir = unit(bend ?? from, to);
  const normal: Point = { x: -endDir.y, y: endDir.x };

  const headBase = move(to, endDir, -HEAD_LENGTH);
  const bodyEnd = move(to, endDir, -(HEAD_LENGTH - HEAD_OVERLAP));

  const body = [
    move(from, startDir, START_OFFSET),
    ...(bend ? [bend] : []),
    bodyEnd,
  ];
  const head = [
    to,
    move(headBase, normal, HEAD_HALF_WIDTH),
    move(headBase, normal, -HEAD_HALF_WIDTH),
  ];

  return { body, head };
}

export function BestMoveArrows({ arrows, displayFiles, displayRanks }: Props) {
  if (!arrows.length) return null;
  return (
    <svg
      aria-label="Stockfish recommended move arrows"
      role="img"
      className="pointer-events-none absolute inset-0 z-20 h-full w-full overflow-visible"
      viewBox="0 0 800 800"
      preserveAspectRatio="none"
    >
      {arrows.map((arrow, index) => {
        const fromFile = displayFiles.indexOf(
          arrow.from[0] as (typeof FILES)[number],
        );
        const fromRank = displayRanks.indexOf(
          arrow.from[1] as (typeof RANKS)[number],
        );
        const toFile = displayFiles.indexOf(
          arrow.to[0] as (typeof FILES)[number],
        );
        const toRank = displayRanks.indexOf(
          arrow.to[1] as (typeof RANKS)[number],
        );
        if ([fromFile, fromRank, toFile, toRank].some((i) => i < 0))
          return null;

        const from: Point = {
          x: (fromFile + 0.5) * SQUARE,
          y: (fromRank + 0.5) * SQUARE,
        };
        const to: Point = {
          x: (toFile + 0.5) * SQUARE,
          y: (toRank + 0.5) * SQUARE,
        };
        if (from.x === to.x && from.y === to.y) return null;

        const { body, head } = buildArrow(from, to);
        const label = index === 0 ? "Best move" : `Candidate ${index + 1}`;
        const color = index === 0 ? BEST_COLOR : OTHER_COLOR;

        // Opacity is applied to the whole group, so the body and head blend as one
        // flat shape (overlapping arrows still darken where they cross, like the reference).
        return (
          <g
            key={`${arrow.from}-${arrow.to}`}
            opacity={OPACITIES[index] ?? 0.5}
          >
            <title>{`${label}: ${arrow.from} to ${arrow.to}`}</title>
            <polyline
              points={toPoints(body)}
              fill="none"
              stroke={color}
              strokeWidth={BODY_WIDTH}
              strokeLinejoin="miter"
              strokeLinecap="butt"
            />
            <polygon points={toPoints(head)} fill={color} />
          </g>
        );
      })}
    </svg>
  );
}
