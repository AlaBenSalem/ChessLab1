import type { ColorChoice, TimeControl } from "../../../hooks/useComputerGame";
import { TIME_CONTROLS } from "../../../hooks/useComputerGame";
import { optionClass } from "../styles";

interface GameModeSelectorProps {
  rated: boolean;
  onChange: (rated: boolean) => void;
  authenticated?: boolean;
  rankedLabel?: string;
  casualLabel?: string;
  description?: string;
}

export function GameModeSelector({
  rated,
  onChange,
  authenticated = true,
  rankedLabel = "Ranked",
  casualLabel = "Casual",
  description,
}: GameModeSelectorProps) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-bold text-stone-400">Game mode</legend>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          aria-pressed={rated}
          disabled={!authenticated}
          onClick={() => onChange(true)}
          className={`${optionClass(rated)} disabled:cursor-not-allowed disabled:opacity-50`}
        >
          {rankedLabel}
        </button>
        <button
          type="button"
          aria-pressed={!rated}
          onClick={() => onChange(false)}
          className={optionClass(!rated)}
        >
          {casualLabel}
        </button>
      </div>
      {description && <p className="mt-2 text-xs leading-relaxed text-stone-500">{description}</p>}
    </fieldset>
  );
}

interface TimeControlSelectorProps {
  value: TimeControl;
  onChange: (value: TimeControl) => void;
}

export function TimeControlSelector({ value, onChange }: TimeControlSelectorProps) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-bold text-stone-400">Time control</legend>
      <div className="grid grid-cols-3 gap-2">
        {(Object.keys(TIME_CONTROLS) as TimeControl[]).map((control) => (
          <button
            key={control}
            type="button"
            aria-pressed={value === control}
            onClick={() => onChange(control)}
            className={optionClass(value === control)}
          >
            {control}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

interface ColorChoiceSelectorProps {
  value: ColorChoice;
  onChange: (value: ColorChoice) => void;
  title?: string;
}

export function ColorChoiceSelector({ value, onChange, title = "Your color" }: ColorChoiceSelectorProps) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-bold text-stone-400">{title}</legend>
      <div className="grid grid-cols-3 gap-2">
        {([ ["w", "White"], ["b", "Black"], ["random", "Random"] ] as const).map(([color, label]) => (
          <button
            key={color}
            type="button"
            aria-pressed={value === color}
            onClick={() => onChange(color)}
            className={optionClass(value === color)}
          >
            {label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
