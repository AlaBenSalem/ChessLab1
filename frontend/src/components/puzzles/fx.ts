import { areEffectsEnabled } from '../../lib/haptic';

export type FxName =
  | 'shake' | 'pop' | 'spin' | 'wiggle' | 'bounce'
  | 'nudgeLeft' | 'nudgeRight' | 'hop' | 'pulse';

const PRIMARY_SHADOW = '0 10px 26px -10px rgba(135,63,255,0.85)';

interface Preset { keyframes: Keyframe[]; options: KeyframeAnimationOptions }

const PRESETS: Record<FxName, Preset> = {
  shake: {
    keyframes: ['0', '-7px', '6px', '-4px', '2px', '0'].map(x => ({ transform: `translateX(${x})` })),
    options: { duration: 380, easing: 'ease-in-out' },
  },
  pop: {
    keyframes: [
      { transform: 'scale(0.97)', opacity: 0.7 },
      { transform: 'scale(1.02)', opacity: 1, offset: 0.6 },
      { transform: 'scale(1)', opacity: 1 },
    ],
    options: { duration: 260, easing: 'ease-out' },
  },
  spin: {
    keyframes: [{ transform: 'rotate(0deg)' }, { transform: 'rotate(-360deg)' }],
    options: { duration: 520, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' },
  },
  wiggle: {
    keyframes: ['0', '-16deg', '12deg', '-8deg', '4deg', '0'].map(r => ({ transform: `rotate(${r})` })),
    options: { duration: 440, easing: 'ease-in-out' },
  },
  bounce: {
    keyframes: ['0', '-5px', '0', '-2px', '0'].map(y => ({ transform: `translateY(${y})` })),
    options: { duration: 400, easing: 'ease-out' },
  },
  nudgeRight: {
    keyframes: ['0', '6px', '0'].map(x => ({ transform: `translateX(${x})` })),
    options: { duration: 300, easing: 'ease-out' },
  },
  nudgeLeft: {
    keyframes: ['0', '-6px', '0'].map(x => ({ transform: `translateX(${x})` })),
    options: { duration: 300, easing: 'ease-out' },
  },
  // The knight's L-shaped jump: two up, one over, then home again.
  hop: {
    keyframes: [
      { transform: 'translate(0, 0) rotate(0deg)' },
      { transform: 'translate(0, -30px) rotate(-5deg)', offset: 0.3 },
      { transform: 'translate(22px, -34px) rotate(7deg)', offset: 0.62 },
      { transform: 'translate(22px, 0) rotate(0deg)', offset: 0.8 },
      { transform: 'translate(0, 0) rotate(0deg)' },
    ],
    options: { duration: 900, easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)' },
  },
  // Attention ring for the primary button.
  pulse: {
    keyframes: [
      { transform: 'scale(1)', boxShadow: `${PRIMARY_SHADOW}, 0 0 0 0 rgba(168,85,247,0.65)` },
      { transform: 'scale(1.035)', boxShadow: `${PRIMARY_SHADOW}, 0 0 0 8px rgba(168,85,247,0)`, offset: 0.5 },
      { transform: 'scale(1)', boxShadow: `${PRIMARY_SHADOW}, 0 0 0 0 rgba(168,85,247,0)` },
    ],
    options: { duration: 700, easing: 'ease-out' },
  },
};

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function canAnimate(el: Element | null | undefined): el is Element {
  return Boolean(el)
    && typeof (el as Element).animate === 'function'
    && areEffectsEnabled()
    && !prefersReducedMotion();
}

/** Plays a one-shot animation. Safe to call repeatedly; never remounts anything. */
export function playFx(el: Element | null | undefined, name: FxName | undefined): void {
  if (!name || !canAnimate(el)) return;
  const { keyframes, options } = PRESETS[name];
  el.animate(keyframes, options);
}

/** Flashes an overlay ring (the overlay must sit at opacity 0 by default). */
export function flashRing(el: HTMLElement | null, color: string): void {
  if (!canAnimate(el)) return;
  el.style.boxShadow = `inset 0 0 0 3px ${color}, inset 0 0 48px ${color}`;
  el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.22 }, { opacity: 0 }], {
    duration: 750,
    easing: 'ease-out',
  });
}
