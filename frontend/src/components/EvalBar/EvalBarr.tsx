import { useEffect } from "react";
import { motion, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { evaluationBarState } from "../../lib/accuracy";

interface Props {
  /** Centipawns from White's perspective. */
  evalCp: number | null;
  /** Mate distance from White's perspective; signed zero identifies the winner. */
  mate: number | null;
  height?: string;
}

const BAR_W = 30;
const WHITE = "#f3f3f3";
const BLACK = "#383632";
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function EvalBar({ evalCp, mate, height = "480px" }: Props) {
  const reduce = useReducedMotion() ?? false;
  const { label, whiteAhead, level: target } = evaluationBarState(evalCp, mate);
  const level = useSpring(target, reduce
    ? { stiffness: 300, damping: 40 }
    : { stiffness: 180, damping: 28 });
  useEffect(() => level.set(target), [target, level]);
  const whiteShare = useTransform(level, value => clamp(value / 100, 0, 1));

  return (
    <div
      className="relative overflow-hidden rounded border border-gray-700"
      style={{ width: BAR_W, height, backgroundColor: BLACK }}
      role="meter"
      aria-label="Evaluation bar"
      aria-valuetext={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamp(Math.round(target), 0, 100)}
    >
      <motion.div
        aria-hidden
        className="absolute inset-0"
        style={{ backgroundColor: WHITE, scaleY: whiteShare, transformOrigin: "bottom" }}
      />
      <span
        className="pointer-events-none absolute inset-x-0 z-10 whitespace-nowrap text-center text-[11px] font-bold leading-none tabular-nums tracking-tight"
        style={{
          ...(whiteAhead ? { bottom: 4 } : { top: 4 }),
          color: whiteAhead ? BLACK : WHITE,
        }}
      >
        {label}
      </span>
    </div>
  );
}
