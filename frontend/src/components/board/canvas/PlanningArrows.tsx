import { useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { Square } from "chess.js";
import { FILES, RANKS } from "../../../types/chess";
import type { BestMoveArrow } from "./BestMoveArrows";

type Point = { x: number; y: number };

const SQUARE = 100;
const COLOR = "#35d04f";
const START_OFFSET = 32;
const BODY_WIDTH = 22;
const HEAD_LENGTH = 38;
const HEAD_HALF_WIDTH = 26;
const HEAD_OVERLAP = 2;

const unit = (a: Point, b: Point): Point => {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
};

const move = (p: Point, dir: Point, distance: number): Point => ({
  x: p.x + dir.x * distance,
  y: p.y + dir.y * distance,
});

const toPoints = (points: Point[]) =>
  points.map((point) => `${point.x},${point.y}`).join(" ");

function buildArrow(from: Point, to: Point) {
  const filesApart = Math.round(Math.abs(to.x - from.x) / SQUARE);
  const ranksApart = Math.round(Math.abs(to.y - from.y) / SQUARE);
  const isKnightMove =
    (filesApart === 1 && ranksApart === 2) ||
    (filesApart === 2 && ranksApart === 1);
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

  return {
    body: [move(from, startDir, START_OFFSET), ...(bend ? [bend] : []), bodyEnd],
    head: [
      to,
      move(headBase, normal, HEAD_HALF_WIDTH),
      move(headBase, normal, -HEAD_HALF_WIDTH),
    ],
  };
}

interface HookOptions {
  displayFiles: readonly string[];
  displayRanks: readonly string[];
}

function squareAtPoint(
  event: ReactPointerEvent<HTMLDivElement>,
  displayFiles: readonly string[],
  displayRanks: readonly string[],
): Square | null {
  const bounds = event.currentTarget.getBoundingClientRect();
  const column = Math.floor(((event.clientX - bounds.left) / bounds.width) * 8);
  const row = Math.floor(((event.clientY - bounds.top) / bounds.height) * 8);
  if (column < 0 || column > 7 || row < 0 || row > 7) return null;
  const file = displayFiles[column] as (typeof FILES)[number] | undefined;
  const rank = displayRanks[row] as (typeof RANKS)[number] | undefined;
  return file && rank ? (`${file}${rank}` as Square) : null;
}

export function usePlanningArrows({ displayFiles, displayRanks }: HookOptions) {
  const [arrows, setArrows] = useState<BestMoveArrow[]>([]);
  const [circles, setCircles] = useState<Square[]>([]);
  const drag = useRef<{ from: Square; pointerId: number } | null>(null);
  const [preview, setPreview] = useState<BestMoveArrow | null>(null);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button === 0) {
      setArrows([]);
      setCircles([]);
      return;
    }
    if (event.button !== 2) return;
    event.preventDefault();
    const from = squareAtPoint(event, displayFiles, displayRanks);
    if (!from) return;
    drag.current = { from, pointerId: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
    setPreview({ from, to: from });
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    const to = squareAtPoint(event, displayFiles, displayRanks);
    if (to) setPreview({ from: drag.current.from, to });
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const activeDrag = drag.current;
    if (!activeDrag || activeDrag.pointerId !== event.pointerId) return;
    event.preventDefault();
    const to = squareAtPoint(event, displayFiles, displayRanks);
    drag.current = null;
    setPreview(null);
    if (!to) return;

    if (activeDrag.from === to) {
      setCircles((current) =>
        current.includes(to)
          ? current.filter((square) => square !== to)
          : [...current, to],
      );
      return;
    }
    setCircles((current) => current.filter((square) => square !== activeDrag.from && square !== to));
    setArrows((current) => {
      const exists = current.some((arrow) => arrow.from === activeDrag.from && arrow.to === to);
      return exists
        ? current.filter((arrow) => arrow.from !== activeDrag.from || arrow.to !== to)
        : [...current, { from: activeDrag.from, to }];
    });
  };

  const onPointerCancel = () => {
    drag.current = null;
    setPreview(null);
  };

  const onContextMenu = (event: React.MouseEvent<HTMLDivElement>) => event.preventDefault();

  return {
    arrows,
    circles,
    preview,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onContextMenu },
  };
}

interface Props {
  arrows: BestMoveArrow[];
  circles: Square[];
  preview: BestMoveArrow | null;
  displayFiles: readonly string[];
  displayRanks: readonly string[];
}

export function PlanningArrows({ arrows, circles, preview, displayFiles, displayRanks }: Props) {
  const allArrows = preview ? [...arrows, preview] : arrows;
  if (!allArrows.length && !circles.length) return null;

  const pointFor = (square: Square): Point | null => {
    const file = displayFiles.indexOf(square[0]);
    const rank = displayRanks.indexOf(square[1]);
    return file < 0 || rank < 0
      ? null
      : { x: (file + 0.5) * SQUARE, y: (rank + 0.5) * SQUARE };
  };

  return (
    <svg
      aria-label="Planned move arrows"
      className="pointer-events-none absolute inset-0 z-20 h-full w-full overflow-visible"
      viewBox="0 0 800 800"
      preserveAspectRatio="none"
    >
      {circles.map((square) => {
        const point = pointFor(square);
        return point ? (
          <circle key={square} cx={point.x} cy={point.y} r="39" fill="none" stroke={COLOR} strokeWidth="12" opacity="0.8" />
        ) : null;
      })}
      {allArrows.map((arrow, index) => {
        const from = pointFor(arrow.from);
        const to = pointFor(arrow.to);
        if (!from || !to || (from.x === to.x && from.y === to.y)) return null;
        const { body, head } = buildArrow(from, to);
        return (
          <g key={`${arrow.from}-${arrow.to}-${index}`} opacity={index === allArrows.length - 1 && preview ? 0.55 : 0.8}>
            <title>{`Planned move: ${arrow.from} to ${arrow.to}`}</title>
            <polyline points={toPoints(body)} fill="none" stroke={COLOR} strokeWidth={BODY_WIDTH} strokeLinejoin="miter" strokeLinecap="butt" />
            <polygon points={toPoints(head)} fill={COLOR} />
          </g>
        );
      })}
    </svg>
  );
}
