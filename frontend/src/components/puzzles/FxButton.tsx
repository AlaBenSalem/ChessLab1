import { useEffect, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, MouseEvent, PointerEvent, ReactNode } from 'react';
import { areEffectsEnabled, haptic, type HapticKind } from '../../lib/haptic';
import { playFx, prefersReducedMotion, type FxName } from './fx';
import { cx } from './ui';

type Variant = 'primary' | 'secondary' | 'ghost' | 'icon';

export interface FxButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  variant?: Variant;
  icon?: ReactNode;
  iconPosition?: 'start' | 'end';
  /** Animation the icon plays when the button is clicked. */
  iconFx?: FxName;
  /** Vibration played on click. Pass false for none. */
  feedback?: HapticKind | false;
  /** Increase this number to pulse the button and draw the eye to it. */
  attentionKey?: number;
  children?: ReactNode;
}

interface Ripple { id: number; x: number; y: number; size: number }

const BASE = [
  'cl-focus relative inline-flex touch-manipulation select-none items-center justify-center gap-2 overflow-hidden whitespace-nowrap font-semibold',
  '[-webkit-tap-highlight-color:transparent]',
  'transition-[transform,box-shadow,background-color,border-color,color,opacity] duration-150 ease-out',
  'active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100',
  'disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none disabled:active:scale-100',
].join(' ');

const VARIANTS: Record<Variant, string> = {
  primary: [
    'h-11 rounded-[13px] px-4 text-sm text-white',
    'bg-[linear-gradient(135deg,#873FFF_0%,#A855F7_100%)]',
    'shadow-[0_10px_26px_-10px_rgba(135,63,255,0.85)]',
    'hover:-translate-y-px hover:shadow-[0_14px_32px_-10px_rgba(168,85,247,0.95)]',
    'disabled:hover:translate-y-0',
    // light sweep on hover
    'before:pointer-events-none before:absolute before:inset-0 before:-translate-x-full',
    'before:bg-[linear-gradient(105deg,transparent_30%,rgba(255,255,255,0.22)_50%,transparent_70%)]',
    'before:transition-transform before:duration-700 hover:before:translate-x-full disabled:before:hidden',
  ].join(' '),
  secondary: [
    'h-11 rounded-[13px] border border-[#873FFF]/25 bg-[#211F3B] px-4 text-sm text-[#F5F3FF]',
    'hover:border-[#A855F7]/60 hover:bg-[#2A2750] hover:shadow-[0_8px_22px_-14px_rgba(135,63,255,0.9)]',
    'aria-pressed:border-[#A855F7]/70 aria-pressed:bg-[#2F2A5C]',
    'disabled:hover:border-[#873FFF]/25 disabled:hover:bg-[#211F3B]',
  ].join(' '),
  ghost: 'h-9 rounded-xl px-3 text-sm text-[#A7A1C4] hover:bg-white/5 hover:text-[#F5F3FF]',
  icon: [
    'h-9 w-9 rounded-xl text-[#A7A1C4] hover:bg-white/5 hover:text-[#F5F3FF]',
    'aria-pressed:bg-[#873FFF]/20 aria-pressed:text-[#C4B5FD]',
  ].join(' '),
};

export function FxButton({
  variant = 'secondary',
  icon,
  iconPosition = 'start',
  iconFx,
  feedback = 'tap',
  attentionKey = 0,
  className,
  children,
  disabled,
  onClick,
  onPointerDown,
  ...rest
}: FxButtonProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const iconRef = useRef<HTMLSpanElement>(null);
  const nextId = useRef(0);
  const [ripples, setRipples] = useState<Ripple[]>([]);

  useEffect(() => {
    if (attentionKey > 0) playFx(buttonRef.current, 'pulse');
  }, [attentionKey]);

  const addRipple = (x: number, y: number, rect: DOMRect) => {
    if (prefersReducedMotion() || !areEffectsEnabled()) return;
    const size = Math.max(rect.width, rect.height) * 2.2;
    setRipples(list => [...list.slice(-5), { id: nextId.current++, x, y, size }]);
  };

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    onPointerDown?.(event);
    if (disabled || event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    addRipple(event.clientX - rect.left, event.clientY - rect.top, rect);
  };

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (event.detail === 0) {
      // Keyboard activation has no pointer position, so ripple from the centre.
      const rect = event.currentTarget.getBoundingClientRect();
      addRipple(rect.width / 2, rect.height / 2, rect);
    }
    if (feedback) haptic(feedback);
    playFx(iconRef.current, iconFx);
    onClick?.(event);
  };

  const iconNode = icon ? <span ref={iconRef} className="inline-flex">{icon}</span> : null;

  return (
    <button
      ref={buttonRef}
      type="button"
      {...rest}
      disabled={disabled}
      onPointerDown={handlePointerDown}
      onClick={handleClick}
      className={cx(BASE, VARIANTS[variant], className)}
    >
      <span className="relative z-10 inline-flex items-center justify-center gap-2">
        {iconPosition === 'start' && iconNode}
        {children}
        {iconPosition === 'end' && iconNode}
      </span>
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
        {ripples.map(ripple => (
          <span
            key={ripple.id}
            className="cl-ripple"
            style={{ left: ripple.x, top: ripple.y, width: ripple.size, height: ripple.size }}
            onAnimationEnd={() => setRipples(list => list.filter(item => item.id !== ripple.id))}
          />
        ))}
      </span>
    </button>
  );
}
