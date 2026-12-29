import { Clock } from "lucide-react";

interface Props {
  text: string;
  running: boolean;
  low: boolean;
}

export function ClockBox({ text, running, low }: Props) {
  return (
    <div
      className={`flex h-14 shrink-0 items-center justify-end gap-2 rounded-lg px-3 font-semibold tabular-nums transition-colors sm:h-[72px] sm:gap-3 sm:px-5 ${
        running ? "bg-[#262626] text-white" : "bg-[#6b6b6b] text-stone-100"
      }`}
      aria-label={`Clock ${text}`}
    >
      {running && (
        <Clock
          size={32}
          strokeWidth={2.4}
          className={`mr-auto h-6 w-6 sm:h-8 sm:w-8 ${low ? "text-red-400" : "text-emerald-400"}`}
        />
      )}
      <span
        className={`text-3xl leading-none tracking-wide sm:text-[46px] ${low ? "text-red-400" : ""}`}
      >
        {text}
      </span>
    </div>
  );
}
