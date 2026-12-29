import { motion, useReducedMotion } from "framer-motion";
import type { PlayerAccuracyReport } from "../../hooks/useGameAnalysis";
import { MOVE_CLASS_LIST } from "../../lib/moveClasses";
import { MoveBadge } from "../badges/MoveBadge";

interface AccuracyProps {
  white: PlayerAccuracyReport;
  black: PlayerAccuracyReport;
}

interface SummaryProps {
  white: PlayerAccuracyReport;
  black: PlayerAccuracyReport;
}

export function AccuracyComparison({ white, black }: AccuracyProps) {
  return (
    <section aria-label="Player accuracy" className="min-w-0 rounded-xl border border-white/[0.08] bg-[#292825] p-3 sm:p-4">
      <h3 className="mb-2 text-[10px] font-bold uppercase tracking-[0.12em] text-stone-400">Accuracy</h3>
      <div className="grid min-w-0 grid-cols-2 divide-x divide-white/[0.1]">
        <AccuracySide report={white} side="White" />
        <AccuracySide report={black} side="Black" />
      </div>
    </section>
  );
}

export function MoveClassificationSummary({ white, black }: SummaryProps) {
  return (
    <section aria-labelledby="move-classification-summary-title" className="min-w-0 rounded-xl border border-white/[0.08] bg-[#292825] p-3 sm:p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_2.25rem_2.25rem] items-center gap-x-2 gap-y-1 sm:grid-cols-[minmax(0,1fr)_2.75rem_2.75rem]">
        <h3 id="move-classification-summary-title" className="pb-1 text-[10px] font-bold uppercase tracking-[0.12em] text-stone-400 sm:text-[11px]">Move quality</h3>
        <span className="pb-1 text-center text-[10px] font-bold text-stone-300">White</span>
        <span className="pb-1 text-center text-[10px] font-bold text-stone-300">Black</span>
        {MOVE_CLASS_LIST.map((moveClass) => (
          <div key={moveClass.id} className="contents">
            <span className="flex min-w-0 items-center gap-2 py-[3px] text-[11px] font-medium text-stone-200 sm:text-xs">
              <MoveBadge kind={moveClass.id} size="list" className="!h-[18px] !w-[18px]" />
              <span className="min-w-0 break-words">{moveClass.label}</span>
            </span>
            <Count value={white.counts[moveClass.id]} label={`${white.counts[moveClass.id]} White ${moveClass.label} moves`} />
            <Count value={black.counts[moveClass.id]} label={`${black.counts[moveClass.id]} Black ${moveClass.label} moves`} />
          </div>
        ))}
      </div>
    </section>
  );
}

function AccuracySide({ report, side }: { report: PlayerAccuracyReport; side: "White" | "Black" }) {
  const reduceMotion = useReducedMotion();
  const value = Math.min(100, Math.max(0, Number.isFinite(report.accuracy) ? report.accuracy : 0));
  const radius = 20;
  const circumference = 2 * Math.PI * radius;
  const progress = (value / 100) * circumference;
  const color = side === "White" ? "#82b64b" : "#e7b746";

  return (
    <div className={`flex min-w-0 items-center gap-2 px-1 py-2 sm:gap-3 sm:px-3 ${side === "Black" ? "justify-end" : "justify-start"}`}>
      {side === "White" && <AccuracyRing side={side} value={value} radius={radius} circumference={circumference} progress={progress} color={color} reduceMotion={reduceMotion} />}
      <div className={`min-w-0 ${side === "Black" ? "text-right" : "text-left"}`}>
        <p className="text-[9px] font-bold text-stone-200 sm:text-[10px]">{side}</p>
        <p className="mt-0.5 text-lg font-extrabold leading-none tabular-nums text-stone-100 sm:text-xl">{value.toFixed(1)}<span className="text-[10px] font-semibold">%</span></p>
      </div>
      {side === "Black" && <AccuracyRing side={side} value={value} radius={radius} circumference={circumference} progress={progress} color={color} reduceMotion={reduceMotion} />}
    </div>
  );
}

function AccuracyRing({ side, value, radius, circumference, progress, color, reduceMotion }: {
  side: string; value: number; radius: number; circumference: number; progress: number; color: string; reduceMotion: boolean | null;
}) {
  return (
    <svg viewBox="0 0 52 52" className="h-10 w-10 shrink-0 sm:h-12 sm:w-12" role="img" aria-label={`${side} accuracy ${value.toFixed(1)} percent`}>
      <circle cx="26" cy="26" r={radius} fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="5" />
      <motion.circle
        cx="26" cy="26" r={radius} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round"
        strokeDasharray={`${progress} ${circumference}`} transform="rotate(-90 26 26)"
        initial={reduceMotion ? false : { strokeDasharray: `0 ${circumference}` }}
        animate={{ strokeDasharray: `${progress} ${circumference}` }}
        transition={reduceMotion ? { duration: 0 } : { duration: 0.65, ease: "easeOut" }}
      />
    </svg>
  );
}

function Count({ value, label }: { value: number; label: string }) {
  return <span aria-label={label} className={`text-center text-xs font-semibold tabular-nums ${value > 0 ? "text-stone-200" : "text-stone-500"}`}>{value}</span>;
}
