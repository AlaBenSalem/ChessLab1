import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import { Check, ChevronDown, Zap } from 'lucide-react';
import { haptic } from '../../lib/haptic';
import { DIFFICULTY_OPTIONS } from './feedback';
import { playFx } from './fx';
import { cx, SECTION_TITLE } from './ui';

interface Props {
  value: string;
  onChange: (value: string) => void;
  /** Shown when the chosen level will only apply from the next puzzle. */
  note?: string | null;
}

/** Select-only combobox: custom look, full keyboard support, ARIA listbox semantics. */
export function PuzzleDifficultySelector({ value, onChange, note }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const zapRef = useRef<HTMLSpanElement>(null);
  const previousValue = useRef(value);
  const labelId = useId();
  const listId = useId();

  const selectedIndex = Math.max(0, DIFFICULTY_OPTIONS.findIndex(option => option.value === value));
  const selected = DIFFICULTY_OPTIONS[selectedIndex];

  useEffect(() => {
    if (!open) return;
    const close = (event: globalThis.PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  useEffect(() => {
    if (previousValue.current !== value) playFx(zapRef.current, 'bounce');
    previousValue.current = value;
  }, [value]);

  const openList = () => {
    setActive(selectedIndex);
    setOpen(true);
    haptic('select');
  };

  const commit = (index: number) => {
    const option = DIFFICULTY_OPTIONS[index];
    setOpen(false);
    if (!option) return;
    haptic('select');
    if (option.value !== value) onChange(option.value);
  };

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (!open) return openList();
    // detail === 0 means Enter/Space on the keyboard: choose the highlighted row.
    if (event.detail === 0) commit(active);
    else setOpen(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const last = DIFFICULTY_OPTIONS.length - 1;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (!open) openList();
        else setActive(index => Math.min(last, index + 1));
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (!open) openList();
        else setActive(index => Math.max(0, index - 1));
        break;
      case 'Home':
        if (open) { event.preventDefault(); setActive(0); }
        break;
      case 'End':
        if (open) { event.preventDefault(); setActive(last); }
        break;
      case 'Escape':
        if (open) { event.preventDefault(); setOpen(false); }
        break;
      case 'Tab':
        setOpen(false);
        break;
    }
  };

  return (
    <div ref={rootRef} className="relative">
      <h3 id={labelId} className={cx(SECTION_TITLE, 'mb-2')}>Difficulty</h3>
      <button
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-labelledby={labelId}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        className={cx(
          'cl-focus flex h-12 w-full items-center gap-3 rounded-[14px] border bg-[#211F3B] px-3 text-left',
          'transition-[border-color,box-shadow,background-color] duration-150 active:scale-[0.99]',
          open
            ? 'border-[#A855F7] shadow-[0_0_0_3px_rgba(135,63,255,0.22)]'
            : 'border-[#873FFF]/30 hover:border-[#A855F7]/60 hover:bg-[#2A2750]',
        )}
      >
        <span ref={zapRef} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#873FFF]/20 text-[#A855F7]">
          <Zap size={15} fill="currentColor" aria-hidden="true" />
        </span>
        <span className="flex-1 text-sm font-semibold text-[#F5F3FF]">{selected?.label}</span>
        <ChevronDown
          size={18}
          aria-hidden="true"
          className={cx('text-[#A7A1C4] transition-transform duration-200', open && 'rotate-180')}
        />
      </button>

      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-labelledby={labelId}
          className="cl-menu-in absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-[14px] border border-[#873FFF]/35 bg-[#1B1933] p-1 shadow-[0_22px_50px_-18px_rgba(0,0,0,0.95)]"
        >
          {DIFFICULTY_OPTIONS.map((option, index) => (
            <li
              key={option.value}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={option.value === value}
              onMouseDown={(event: MouseEvent<HTMLLIElement>) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => commit(index)}
              className={cx(
                'flex h-10 cursor-pointer items-center justify-between rounded-[10px] px-3 text-sm transition-colors',
                index === active ? 'bg-[#873FFF]/25 text-[#F5F3FF]' : 'text-[#A7A1C4]',
                option.value === value && 'font-semibold text-[#F5F3FF]',
              )}
            >
              {option.label}
              {option.value === value && <Check size={16} className="text-[#A855F7]" aria-hidden="true" />}
            </li>
          ))}
        </ul>
      )}

      {note && <p className="mt-2 text-xs text-[#A7A1C4]">{note}</p>}
    </div>
  );
}
