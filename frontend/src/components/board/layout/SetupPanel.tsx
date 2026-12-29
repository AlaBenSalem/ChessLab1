import type {
  ColorChoice,
  Difficulty,
  TimeControl,
} from "../../../hooks/useComputerGame";
import {
  DIFFICULTY_RANGE,
  ENGINE_STRENGTH,
} from "../../../hooks/useComputerGame";
import { Play } from "lucide-react";
import { PRIMARY_BTN, SECONDARY_BTN, PANEL, optionClass } from "../styles";
import { ColorChoiceSelector, GameModeSelector, TimeControlSelector } from "./GameSettingsControls";

interface Props {
  colorChoice: ColorChoice;
  difficulty: Difficulty;
  rated: boolean;
  authenticated: boolean;
  timeControl: TimeControl;
  onColorChoiceChange: (value: ColorChoice) => void;
  onDifficultyChange: (value: Difficulty) => void;
  onRatedChange: (value: boolean) => void;
  onTimeControlChange: (value: TimeControl) => void;
  onClose: () => void;
  onStart: () => void;
}

export function SetupPanel({
  colorChoice,
  difficulty,
  rated,
  authenticated,
  timeControl,
  onColorChoiceChange,
  onDifficultyChange,
  onRatedChange,
  onTimeControlChange,
  onClose,
  onStart,
}: Props) {
  return (
    <section
      className={`${PANEL} flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5 lg:min-h-[520px]`}
    >
      {/* Header */}
      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="break-words text-lg font-extrabold leading-tight text-white xl:text-xl">
            Play vs Computer
          </h2>
          <p className="mt-1 text-[15px] text-stone-400">
            Set up a game on this board.
          </p>
        </div>
        <button type="button" onClick={onClose} className={`${SECONDARY_BTN} shrink-0`}>
          Close
        </button>
      </div>

      <GameModeSelector
        rated={rated}
        onChange={onRatedChange}
        authenticated={authenticated}
        rankedLabel="Ranked"
        description={authenticated ? "A completed ranked game changes your Computer ELO. Stockfish profile ratings are provisional calibration estimates." : "Sign in to play ranked games. Guest games are always casual."}
      />

      {/* Color choice */}
      <ColorChoiceSelector value={colorChoice} onChange={onColorChoiceChange} />

      {/* Difficulty */}
      <div>
        <h3 className="mb-2 text-sm font-bold text-stone-400">Difficulty</h3>
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(ENGINE_STRENGTH) as Difficulty[]).map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => onDifficultyChange(level)}
              className={`${optionClass(difficulty === level)} text-left`}
            >
              <span className="block break-words text-sm font-bold xl:text-base">{level}</span>
              <span className="text-xs font-medium text-stone-400">
                {DIFFICULTY_RANGE[level]} Elo
              </span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-stone-500">
          Engine profile: skill {ENGINE_STRENGTH[difficulty].skill}/20, depth{" "}
          {ENGINE_STRENGTH[difficulty].depth}
        </p>
      </div>

      {/* Time control */}
      <TimeControlSelector value={timeControl} onChange={onTimeControlChange} />

      {/* Footer note + start button */}
      <p className="text-xs leading-relaxed text-stone-500">
        Stockfish runs in a worker. Lower levels use lower skill and shallower
        searches; strength is an estimate.
      </p>
      <button
        type="button"
        onClick={onStart}
        className={`${PRIMARY_BTN} mt-auto`}
      >
        <Play size={20} /> Start game
      </button>
    </section>
  );
}
